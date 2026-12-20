/** 瀏覽器版庫存引擎測試（不需要資料庫） */
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import {
  addShoppingItem,
  addStock,
  completePurchase,
  consumeFromBatch,
  createIngredientRecord,
  discardBatch,
  getStockSummaries,
  recordUsage,
} from "@/local/engine";
import { loadDemoInto } from "@/local/demo";
import { initialState, isState, nextId, type State } from "@/local/types";

const TODAY = "2026-12-20";
const g = () => randomUUID();
let s: State;

/** 與實際存檔流程相同：在副本上執行，失敗就捨棄 */
function tx<T>(fn: (d: State) => T): T {
  const draft = structuredClone(s);
  const r = fn(draft);
  s = draft;
  return r;
}

function mk(name: string, mode: "quantity" | "presence" = "quantity", baseUnit: string | null = "顆") {
  return tx((d) => createIngredientRecord(d, { name, categoryId: d.ingredientCategories[0].id, trackingMode: mode, baseUnit }));
}
const batches = (id: number) => s.batches.filter((b) => b.ingredientId === id).sort((a, b) => a.id - b.id);
const add = (ingredientId: number, quantity: number | null, purchaseDate: string, expiryDate: string | null, unitConversionId?: number) =>
  tx((d) => addStock(d, { operationGroup: g(), ingredientId, purchaseDate, quantity, expiryDate, unitConversionId }));

function assertLedgerConsistent(id: number) {
  const book = batches(id).filter((b) => b.status === "active").reduce((x, b) => x + (b.remainingQuantity ?? 0), 0);
  const last = s.transactions.filter((t) => t.ingredientId === id).sort((a, b) => b.id - a.id)[0];
  expect(Math.round(book * 1000) / 1000).toBe(last.totalAfter);
}

beforeEach(() => {
  s = initialState();
});

describe("初始資料", () => {
  it("建立 10 個預設食材分類，「其他」不可刪除", () => {
    expect(s.ingredientCategories.map((c) => c.name)).toEqual(["蔬菜", "水果", "肉類", "海鮮", "乳製品", "蛋類", "主食", "乾貨", "調味料", "其他"]);
    expect(s.ingredientCategories.find((c) => c.isFallback)?.name).toBe("其他");
    expect(isState(s)).toBe(true);
  });
  it("示範資料可以載入，且帳面一致", () => {
    tx((d) => loadDemoInto(d));
    expect(s.recipes).toHaveLength(1);
    for (const i of s.ingredients.filter((x) => x.trackingMode === "quantity")) assertLedgerConsistent(i.id);
  });
});

describe("入庫", () => {
  it("新增批次並寫入購買異動紀錄", () => {
    const egg = mk("雞蛋");
    add(egg.id, 10, "2026-12-01", "2026-12-29");
    expect(getStockSummaries(s, { today: TODAY }).get(egg.id)!.available).toBe(10);
    expect(s.transactions[0]).toMatchObject({ type: "purchase", quantityChange: 10, totalBefore: 0, totalAfter: 10 });
  });
  it("換算單位入庫", () => {
    const egg = mk("雞蛋");
    const box = tx((d) => {
      const id = nextId(d, "unitConversions");
      d.unitConversions.push({ id, ingredientId: egg.id, unitName: "盒", ratioToBase: 10 });
      return id;
    });
    add(egg.id, 2, TODAY, null, box);
    expect(getStockSummaries(s, { today: TODAY }).get(egg.id)!.available).toBe(20);
  });
  it("同一個 operationGroup 只入庫一次", () => {
    const egg = mk("雞蛋");
    const op = g();
    const r1 = tx((d) => addStock(d, { operationGroup: op, ingredientId: egg.id, purchaseDate: TODAY, quantity: 5, expiryDate: null }));
    const r2 = tx((d) => addStock(d, { operationGroup: op, ingredientId: egg.id, purchaseDate: TODAY, quantity: 5, expiryDate: null }));
    expect([r1.duplicate, r2.duplicate]).toEqual([false, true]);
    expect(batches(egg.id)).toHaveLength(1);
  });
  it("同名食材不可重複建立", () => {
    mk("雞蛋");
    expect(() => mk("雞蛋")).toThrow(/已經有/);
  });
});

describe("記錄使用：先到期先扣", () => {
  it("先扣期限較早的批次", () => {
    const egg = mk("雞蛋");
    add(egg.id, 10, "2026-12-01", "2026-12-29");
    add(egg.id, 10, "2026-12-10", "2026-12-20");
    tx((d) => recordUsage(d, { operationGroup: g(), items: [{ ingredientId: egg.id, quantity: 12 }], today: TODAY }));
    const [a, b] = batches(egg.id);
    expect(b).toMatchObject({ remainingQuantity: 0, status: "depleted" });
    expect(a).toMatchObject({ remainingQuantity: 8, status: "active" });
    const t = s.transactions.find((x) => x.type === "usage")!;
    expect(t).toMatchObject({ quantityChange: -12, totalBefore: 20, totalAfter: 8 });
    expect(s.transactionBatches.filter((l) => l.transactionId === t.id)).toHaveLength(2);
    assertLedgerConsistent(egg.id);
  });
  it("沒有期限的批次最後扣", () => {
    const rice = mk("米", "quantity", "g");
    add(rice.id, 500, "2026-11-01", null);
    add(rice.id, 500, "2026-12-01", "2027-06-01");
    tx((d) => recordUsage(d, { operationGroup: g(), items: [{ ingredientId: rice.id, quantity: 300 }], today: TODAY }));
    expect(batches(rice.id).map((b) => b.remainingQuantity)).toEqual([500, 200]);
  });
  it("過期批次不算可用庫存，自動扣除時跳過", () => {
    const egg = mk("雞蛋");
    add(egg.id, 4, "2026-12-01", "2026-12-19");
    add(egg.id, 10, "2026-12-10", "2026-12-29");
    const st = getStockSummaries(s, { today: TODAY }).get(egg.id)!;
    expect([st.available, st.expiredQuantity]).toEqual([10, 4]);
    tx((d) => recordUsage(d, { operationGroup: g(), items: [{ ingredientId: egg.id, quantity: 3 }], today: TODAY }));
    expect(batches(egg.id).map((b) => b.remainingQuantity)).toEqual([4, 7]);
    assertLedgerConsistent(egg.id);
  });
  it("可用庫存不足時拒絕，且整筆不改動", () => {
    const egg = mk("雞蛋");
    const milk = mk("牛奶", "quantity", "ml");
    add(egg.id, 5, TODAY, null);
    add(milk.id, 1000, TODAY, null);
    const before = structuredClone(s);
    expect(() =>
      tx((d) => recordUsage(d, { operationGroup: g(), items: [{ ingredientId: milk.id, quantity: 200 }, { ingredientId: egg.id, quantity: 8 }], today: TODAY })),
    ).toThrow(/可用庫存只有 5/);
    expect(s).toEqual(before);
  });
  it("同一個 operationGroup 只扣一次", () => {
    const egg = mk("雞蛋");
    add(egg.id, 10, TODAY, null);
    const op = g();
    const input = { operationGroup: op, items: [{ ingredientId: egg.id, quantity: 3 }], today: TODAY };
    tx((d) => recordUsage(d, input));
    expect(tx((d) => recordUsage(d, input)).duplicate).toBe(true);
    expect(batches(egg.id)[0].remainingQuantity).toBe(7);
  });
  it("同一種食材出現兩次會合併成一筆", () => {
    const egg = mk("雞蛋");
    add(egg.id, 10, TODAY, null);
    tx((d) => recordUsage(d, { operationGroup: g(), items: [{ ingredientId: egg.id, quantity: 2 }, { ingredientId: egg.id, quantity: 3 }], today: TODAY }));
    const usage = s.transactions.filter((t) => t.type === "usage");
    expect(usage).toHaveLength(1);
    expect(usage[0].quantityChange).toBe(-5);
  });
  it("小數不會累積浮點誤差", () => {
    const milk = mk("牛奶", "quantity", "L");
    add(milk.id, 0.3, TODAY, null);
    tx((d) => recordUsage(d, { operationGroup: g(), items: [{ ingredientId: milk.id, quantity: 0.1 }], today: TODAY }));
    tx((d) => recordUsage(d, { operationGroup: g(), items: [{ ingredientId: milk.id, quantity: 0.2 }], today: TODAY }));
    expect(batches(milk.id)[0]).toMatchObject({ remainingQuantity: 0, status: "depleted" });
  });
});

describe("只記有無的食材", () => {
  it("有可用批次算「有」，標記用完後算「缺」", () => {
    const soy = mk("醬油", "presence");
    add(soy.id, null, TODAY, "2027-06-01");
    expect(getStockSummaries(s, { today: TODAY }).get(soy.id)!.hasAvailable).toBe(true);
    tx((d) => recordUsage(d, { operationGroup: g(), items: [], markOutIngredientIds: [soy.id], today: TODAY }));
    expect(getStockSummaries(s, { today: TODAY }).get(soy.id)!.hasAvailable).toBe(false);
    expect(s.transactions.find((t) => t.type === "mark_out")!.quantityChange).toBeNull();
  });
  it("不能用數量扣除", () => {
    const soy = mk("醬油", "presence");
    add(soy.id, null, TODAY, null);
    expect(() => tx((d) => recordUsage(d, { operationGroup: g(), items: [{ ingredientId: soy.id, quantity: 1 }], today: TODAY }))).toThrow(/只記有無/);
  });
  it("過期的醬油不算「有」", () => {
    const soy = mk("醬油", "presence");
    add(soy.id, null, "2026-01-01", "2026-12-01");
    const st = getStockSummaries(s, { today: TODAY }).get(soy.id)!;
    expect([st.hasAvailable, st.expiredBatchCount]).toEqual([false, 1]);
  });
});

describe("到期管理", () => {
  it("可以從過期批次扣除", () => {
    const egg = mk("雞蛋");
    const r = add(egg.id, 4, "2026-12-01", "2026-12-19") as { batchId: number };
    tx((d) => consumeFromBatch(d, { operationGroup: g(), batchId: r.batchId, quantity: 4 }));
    expect(batches(egg.id)[0]).toMatchObject({ remainingQuantity: 0, status: "depleted" });
    assertLedgerConsistent(egg.id);
  });
  it("丟棄批次寫入 discard 紀錄", () => {
    const egg = mk("雞蛋");
    const r = add(egg.id, 4, "2026-12-01", "2026-12-19") as { batchId: number };
    add(egg.id, 6, "2026-12-10", null);
    tx((d) => discardBatch(d, { operationGroup: g(), batchId: r.batchId }));
    expect(s.transactions.find((t) => t.type === "discard")).toMatchObject({ quantityChange: -4, totalBefore: 10, totalAfter: 6 });
    assertLedgerConsistent(egg.id);
  });
});

describe("購物清單", () => {
  it("已在待購買時詢問，合併或更新", () => {
    const potato = mk("馬鈴薯");
    expect(tx((d) => addShoppingItem(d, { ingredientId: potato.id, quantity: 2, sourceType: "manual", mode: "ask" })).status).toBe("added");
    expect(tx((d) => addShoppingItem(d, { ingredientId: potato.id, quantity: 3, sourceType: "recipe", mode: "ask" }))).toMatchObject({
      status: "conflict",
      conflict: { existingQuantity: 2, incomingQuantity: 3, mergedQuantity: 5 },
    });
    tx((d) => addShoppingItem(d, { ingredientId: potato.id, quantity: 3, sourceType: "recipe", mode: "merge" }));
    expect(s.shoppingItems.map((x) => x.plannedQuantity)).toEqual([5]);
    tx((d) => addShoppingItem(d, { ingredientId: potato.id, quantity: 3, sourceType: "recipe", mode: "replace" }));
    expect(s.shoppingItems.map((x) => x.plannedQuantity)).toEqual([3]);
  });
  it("原本的項目已劃掉時，直接新增一筆", () => {
    const potato = mk("馬鈴薯");
    tx((d) => addShoppingItem(d, { ingredientId: potato.id, quantity: 2, sourceType: "manual", mode: "ask" }));
    s.shoppingItems[0].status = "checked";
    expect(tx((d) => addShoppingItem(d, { ingredientId: potato.id, quantity: 3, sourceType: "manual", mode: "ask" })).status).toBe("added");
  });
  it("完成採買：只入庫已劃掉的項目，可建立新食材，重複送出不會重複入庫", () => {
    const egg = mk("雞蛋");
    const veg = s.ingredientCategories.find((c) => c.name === "蔬菜")!.id;
    const a = tx((d) => addShoppingItem(d, { ingredientId: egg.id, quantity: 10, sourceType: "manual", mode: "ask" })) as { id: number };
    const b = tx((d) => addShoppingItem(d, { itemName: "高麗菜", quantity: 1, unitText: "顆", sourceType: "manual", mode: "ask" })) as { id: number };
    tx((d) => addShoppingItem(d, { itemName: "衛生紙", sourceType: "manual", mode: "ask" }));
    for (const x of s.shoppingItems) if (x.id === a.id || x.id === b.id) x.status = "checked";
    const op = g();
    const input = {
      operationGroup: op,
      purchaseDate: TODAY,
      items: [
        { shoppingItemId: a.id, ingredientId: egg.id, quantity: 12, expiryDate: "2027-01-05" },
        { shoppingItemId: b.id, newIngredient: { name: "高麗菜", categoryId: veg, trackingMode: "quantity" as const, baseUnit: "顆" }, quantity: 1, expiryDate: null },
      ],
    };
    expect(tx((d) => completePurchase(d, input)).duplicate).toBe(false);
    expect(tx((d) => completePurchase(d, input)).duplicate).toBe(true);
    expect(s.shoppingItems.map((x) => x.status)).toEqual(["purchased", "purchased", "pending"]);
    expect(s.purchaseRecords).toHaveLength(1);
    expect(getStockSummaries(s, { today: TODAY }).get(egg.id)!.available).toBe(12);
  });
  it("完成採買任一項失敗，整筆取消", () => {
    const egg = mk("雞蛋");
    const a = tx((d) => addShoppingItem(d, { ingredientId: egg.id, quantity: 10, sourceType: "manual", mode: "ask" })) as { id: number };
    const b = tx((d) => addShoppingItem(d, { itemName: "不明物品", sourceType: "manual", mode: "ask" })) as { id: number };
    for (const x of s.shoppingItems) x.status = "checked";
    const before = structuredClone(s);
    expect(() =>
      tx((d) =>
        completePurchase(d, {
          operationGroup: g(),
          purchaseDate: TODAY,
          items: [
            { shoppingItemId: a.id, ingredientId: egg.id, quantity: 10, expiryDate: null },
            { shoppingItemId: b.id, quantity: 1, expiryDate: null },
          ],
        }),
      ),
    ).toThrow();
    expect(s).toEqual(before);
  });
});
