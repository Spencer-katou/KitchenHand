/** 第二階段：手動調整、刪除食材、修改期限、分類、標籤、設定 */
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import {
  addShoppingItem,
  addStock,
  adjustStock,
  createIngredientRecord,
  deleteIngredient,
  getStockSummaries,
  recordUsage,
  updateBatchExpiry,
} from "@/local/engine";
import * as M from "@/local/manage";
import { getTransactionLog, listRecipes, listIngredientOptions } from "@/local/queries";
import { initialState, nextId, type State } from "@/local/types";

const TODAY = "2026-12-20";
const g = () => randomUUID();
let s: State;
function tx<T>(fn: (d: State) => T): T {
  const draft = structuredClone(s);
  const r = fn(draft);
  s = draft;
  return r;
}
const mk = (name: string, mode: "quantity" | "presence" = "quantity") =>
  tx((d) => createIngredientRecord(d, { name, categoryId: d.ingredientCategories[0].id, trackingMode: mode, baseUnit: mode === "quantity" ? "顆" : null }));
const add = (id: number, q: number | null, p: string, e: string | null) => tx((d) => addStock(d, { operationGroup: g(), ingredientId: id, purchaseDate: p, quantity: q, expiryDate: e }));
const avail = (id: number) => getStockSummaries(s, { today: TODAY }).get(id)!.available;
function ledgerOk(id: number) {
  const book = s.batches.filter((b) => b.ingredientId === id && b.status === "active").reduce((x, b) => x + (b.remainingQuantity ?? 0), 0);
  const last = s.transactions.filter((t) => t.ingredientId === id).sort((a, b) => b.id - a.id)[0];
  expect(Math.round(book * 1000) / 1000).toBe(last.totalAfter);
}

beforeEach(() => {
  s = initialState();
});

describe("手動調整", () => {
  it("實際比帳面少：依先到期先扣", () => {
    const egg = mk("雞蛋");
    add(egg.id, 6, "2026-12-01", "2026-12-29");
    add(egg.id, 6, "2026-12-10", "2026-12-22");
    tx((d) => adjustStock(d, { operationGroup: g(), ingredientId: egg.id, targetQuantity: 8, note: "盤點", today: TODAY }));
    expect(avail(egg.id)).toBe(8);
    const later = s.batches.find((b) => b.expiryDate === "2026-12-22")!;
    expect(later.remainingQuantity).toBe(2); // 先到期的那批先扣 4
    expect(s.transactions.at(-1)).toMatchObject({ type: "adjustment", quantityChange: -4, note: "盤點" });
    ledgerOk(egg.id);
  });
  it("實際比帳面多：新增盤點調整批次", () => {
    const egg = mk("雞蛋");
    add(egg.id, 3, "2026-12-01", null);
    tx((d) => adjustStock(d, { operationGroup: g(), ingredientId: egg.id, targetQuantity: 5, note: "找到一盒", expiryDate: "2027-01-01", today: TODAY }));
    expect(avail(egg.id)).toBe(5);
    expect(s.batches.at(-1)).toMatchObject({ purchasedQuantity: 2, expiryDate: "2027-01-01", purchaseDate: TODAY });
    ledgerOk(egg.id);
  });
  it("調成 0、過期批次不受影響", () => {
    const egg = mk("雞蛋");
    add(egg.id, 4, "2026-12-01", "2026-12-10"); // 已過期
    add(egg.id, 3, "2026-12-15", null);
    tx((d) => adjustStock(d, { operationGroup: g(), ingredientId: egg.id, targetQuantity: 0, note: "壞掉了", today: TODAY }));
    expect(avail(egg.id)).toBe(0);
    expect(s.batches[0].remainingQuantity).toBe(4);
    ledgerOk(egg.id);
  });
  it("必須填原因、不能和現有相同、只記有無不適用、同一操作只處理一次", () => {
    const egg = mk("雞蛋");
    const soy = mk("醬油", "presence");
    add(egg.id, 3, TODAY, null);
    expect(() => tx((d) => adjustStock(d, { operationGroup: g(), ingredientId: egg.id, targetQuantity: 1, note: " ", today: TODAY }))).toThrow(/原因/);
    expect(() => tx((d) => adjustStock(d, { operationGroup: g(), ingredientId: egg.id, targetQuantity: 3, note: "x", today: TODAY }))).toThrow(/相同/);
    expect(() => tx((d) => adjustStock(d, { operationGroup: g(), ingredientId: soy.id, targetQuantity: 1, note: "x", today: TODAY }))).toThrow(/只記有無/);
    const op = g();
    tx((d) => adjustStock(d, { operationGroup: op, ingredientId: egg.id, targetQuantity: 1, note: "x", today: TODAY }));
    expect(tx((d) => adjustStock(d, { operationGroup: op, ingredientId: egg.id, targetQuantity: 1, note: "x", today: TODAY })).duplicate).toBe(true);
    expect(avail(egg.id)).toBe(1);
  });
});

describe("刪除食材", () => {
  it("有庫存時寫入刪除紀錄並歸零，待購項目移除，已入庫歷史保留，食譜仍保留", () => {
    const egg = mk("雞蛋");
    add(egg.id, 5, TODAY, null);
    tx((d) => addShoppingItem(d, { ingredientId: egg.id, quantity: 2, sourceType: "manual", mode: "ask" }));
    s.shoppingItems.push({ ...s.shoppingItems[0], id: 99, status: "purchased" });
    const rid = tx((d) => {
      const id = nextId(d, "recipes");
      d.recipes.push({ id, categoryId: null, name: "炒蛋", imageUrl: null, servings: 1, note: null, createdAt: "", updatedAt: "" });
      d.recipeIngredients.push({ id: nextId(d, "recipeIngredients"), recipeId: id, ingredientId: egg.id, quantity: 2, unitConversionId: null, displayText: null, prepNote: null, sortOrder: 0 });
      return id;
    });
    tx((d) => deleteIngredient(d, { operationGroup: g(), ingredientId: egg.id }));
    expect(s.ingredients[0].deletedAt).not.toBeNull();
    expect(s.transactions.at(-1)).toMatchObject({ type: "delete", quantityChange: -5, totalAfter: 0 });
    expect(s.batches[0].status).toBe("discarded");
    expect(s.shoppingItems.map((x) => x.status)).toEqual(["purchased"]);
    expect(s.recipeIngredients.filter((ri) => ri.recipeId === rid)).toHaveLength(1);
    expect(listIngredientOptions(s)).toHaveLength(0);
    // 同名可以重新建立
    expect(() => mk("雞蛋")).not.toThrow();
  });
});

describe("修改保存期限", () => {
  it("改期限後，過期批次重新變成可用，並留下 0 數量的紀錄", () => {
    const egg = mk("雞蛋");
    const r = add(egg.id, 4, "2026-12-01", "2026-12-15") as { batchId: number };
    expect(avail(egg.id)).toBe(0);
    tx((d) => updateBatchExpiry(d, { operationGroup: g(), batchId: r.batchId, expiryDate: "2027-01-15" }));
    expect(avail(egg.id)).toBe(4);
    expect(s.transactions.at(-1)).toMatchObject({ type: "adjustment", quantityChange: 0, note: "保存期限 2026/12/15 → 2027/01/15" });
    ledgerOk(egg.id);
    tx((d) => updateBatchExpiry(d, { operationGroup: g(), batchId: r.batchId, expiryDate: null }));
    expect(s.batches[0].expiryDate).toBeNull();
    expect(() => tx((d) => updateBatchExpiry(d, { operationGroup: g(), batchId: r.batchId, expiryDate: null }))).toThrow(/沒有變更/);
  });
});

describe("分類", () => {
  it("刪除食材分類：食材移到「其他」；「其他」不能刪除；新分類排在「其他」前面", () => {
    const egg = mk("雞蛋"); // 在第一個分類（蔬菜）
    const veg = s.ingredientCategories[0].id;
    tx((d) => M.deleteIngredientCategory(d, veg));
    const other = s.ingredientCategories.find((c) => c.isFallback)!;
    expect(s.ingredients.find((i) => i.id === egg.id)!.categoryId).toBe(other.id);
    expect(() => tx((d) => M.deleteIngredientCategory(d, other.id))).toThrow(/不能刪除/);
    tx((d) => M.addIngredientCategory(d, "冷凍食品"));
    const sorted = [...s.ingredientCategories].sort((a, b) => a.sortOrder - b.sortOrder).map((c) => c.name);
    expect(sorted.slice(-2)).toEqual(["冷凍食品", "其他"]);
    expect(() => tx((d) => M.addIngredientCategory(d, "冷凍食品"))).toThrow(/已經有/);
  });
  it("食譜分類：新增、改名、排序、刪除後食譜變成未分類", () => {
    const a = tx((d) => M.addRecipeCategory(d, "早餐")).id;
    const b = tx((d) => M.addRecipeCategory(d, "晚餐")).id;
    tx((d) => M.moveRecipeCategory(d, b, -1));
    expect([...s.recipeCategories].sort((x, y) => x.sortOrder - y.sortOrder).map((c) => c.name)).toEqual(["晚餐", "早餐"]);
    tx((d) => M.renameRecipeCategory(d, a, "早午餐"));
    s.recipes.push({ id: 1, categoryId: a, name: "鬆餅", imageUrl: null, servings: 1, note: null, createdAt: "", updatedAt: "" });
    expect(tx((d) => M.deleteRecipeCategory(d, a)).moved).toBe(1);
    expect(s.recipes[0].categoryId).toBeNull();
  });
});

describe("標籤", () => {
  it("設定標籤、依多個標籤篩選（需全部符合）、改名、刪除", () => {
    for (const [id, name] of [[1, "咖哩"], [2, "炒蛋"]] as const) s.recipes.push({ id, categoryId: null, name, imageUrl: null, servings: 1, note: null, createdAt: String(id), updatedAt: "" });
    tx((d) => M.setRecipeTags(d, 1, ["晚餐", "便當", "晚餐"]));
    tx((d) => M.setRecipeTags(d, 2, ["晚餐", "快速"]));
    expect(s.tags.map((t) => t.name)).toEqual(["晚餐", "便當", "快速"]);
    const id = (n: string) => s.tags.find((t) => t.name === n)!.id;
    expect(listRecipes(s, { tagIds: [id("晚餐")] }).map((r) => r.name).sort()).toEqual(["咖哩", "炒蛋"]);
    expect(listRecipes(s, { tagIds: [id("晚餐"), id("便當")] }).map((r) => r.name)).toEqual(["咖哩"]);
    expect(listRecipes(s).find((r) => r.name === "咖哩")!.tags).toEqual(["便當", "晚餐"]);
    tx((d) => M.renameTag(d, id("快速"), "15分鐘"));
    expect(() => tx((d) => M.renameTag(d, id("15分鐘"), "晚餐"))).toThrow(/已經有/);
    expect(tx((d) => M.deleteTag(d, id("晚餐"))).used).toBe(2);
    expect(s.recipeTags).toHaveLength(2);
  });
});

describe("設定與異動紀錄", () => {
  it("即將到期天數 1–30", () => {
    tx((d) => M.updateSettings(d, { expiryWarningDays: 7 }));
    expect(s.settings.expiryWarningDays).toBe(7);
    expect(() => tx((d) => M.updateSettings(d, { expiryWarningDays: 0 }))).toThrow();
    expect(() => tx((d) => M.updateSettings(d, { expiryWarningDays: 2.5 }))).toThrow();
  });
  it("異動紀錄依操作分組、可依食材與類型篩選", () => {
    const egg = mk("雞蛋");
    const milk = mk("牛奶");
    add(egg.id, 10, TODAY, null);
    add(milk.id, 5, TODAY, null);
    tx((d) => recordUsage(d, { operationGroup: g(), items: [{ ingredientId: egg.id, quantity: 2 }, { ingredientId: milk.id, quantity: 1 }], today: TODAY }));
    const log = getTransactionLog(s);
    expect(log.total).toBe(4);
    expect(log.groups[0]).toMatchObject({ label: "記錄使用" });
    expect(log.groups[0].items).toHaveLength(2);
    expect(log.groups[0].items[0].batches).toHaveLength(1);
    expect(getTransactionLog(s, { ingredientId: egg.id }).total).toBe(2);
    expect(getTransactionLog(s, { type: "purchase" }).groups.map((x) => x.label)).toEqual(["新增庫存", "新增庫存"]);
  });
});
