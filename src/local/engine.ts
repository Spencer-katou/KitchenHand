/**
 * 庫存核心引擎（瀏覽器版）
 *
 * 與伺服器版相同的業務規則，但操作的是記憶體中的資料：
 *   - 每個操作都在一份資料副本上執行，成功才存檔；失敗（丟出錯誤）就整筆捨棄。
 *   - 同一個 operationGroup 只處理一次，重複送出直接回傳 duplicate。
 *   - 先到期先扣；過期批次不算可用庫存；今天到期仍可用。
 *   - 總量由批次加總，不另外儲存；每次變動都寫入異動紀錄。
 *   - 只記有無的食材不扣數量，只能「標記用完」。
 */
import { isValidDate, today as todayFn } from "@/lib/dates";
import { AppError } from "@/lib/errors";
import { EPS, formatQty, round3 } from "@/lib/num";
import { nextId, type Batch, type Ingredient, type State } from "./types";

const now = () => new Date().toISOString();

// ───────────────────────── 查詢 ─────────────────────────

export function isUsableBatch(b: Pick<Batch, "status" | "expiryDate" | "remainingQuantity">, today: string, mode: Ingredient["trackingMode"]) {
  if (b.status !== "active") return false;
  if (b.expiryDate && b.expiryDate < today) return false;
  if (mode === "quantity") return (b.remainingQuantity ?? 0) > EPS;
  return true;
}

export function sortFefo<T extends Pick<Batch, "expiryDate" | "purchaseDate" | "id">>(batches: T[]): T[] {
  return [...batches].sort((a, b) => {
    if (a.expiryDate !== b.expiryDate) {
      if (a.expiryDate === null) return 1;
      if (b.expiryDate === null) return -1;
      return a.expiryDate < b.expiryDate ? -1 : 1;
    }
    if (a.purchaseDate !== b.purchaseDate) return a.purchaseDate < b.purchaseDate ? -1 : 1;
    return a.id - b.id;
  });
}

export type StockSummary = {
  ingredientId: number;
  trackingMode: Ingredient["trackingMode"];
  available: number;
  expiredQuantity: number;
  hasAvailable: boolean;
  expiredBatchCount: number;
  nearestExpiry: string | null;
};

export function getStockSummaries(s: State, opts: { ingredientIds?: number[]; today?: string } = {}): Map<number, StockSummary> {
  const today = opts.today ?? todayFn();
  const wanted = opts.ingredientIds ? new Set(opts.ingredientIds) : null;
  const map = new Map<number, StockSummary>();
  for (const i of s.ingredients) {
    if (i.deletedAt || (wanted && !wanted.has(i.id))) continue;
    map.set(i.id, { ingredientId: i.id, trackingMode: i.trackingMode, available: 0, expiredQuantity: 0, hasAvailable: false, expiredBatchCount: 0, nearestExpiry: null });
  }
  for (const b of s.batches) {
    if (b.status !== "active") continue;
    const sum = map.get(b.ingredientId);
    if (!sum) continue;
    if (b.expiryDate && b.expiryDate < today) {
      if (sum.trackingMode === "presence" || (b.remainingQuantity ?? 0) > EPS) sum.expiredBatchCount++;
      sum.expiredQuantity = round3(sum.expiredQuantity + (b.remainingQuantity ?? 0));
      continue;
    }
    if (!isUsableBatch(b, today, sum.trackingMode)) continue;
    sum.hasAvailable = true;
    sum.available = round3(sum.available + (b.remainingQuantity ?? 0));
    if (b.expiryDate && (!sum.nearestExpiry || b.expiryDate < sum.nearestExpiry)) sum.nearestExpiry = b.expiryDate;
  }
  for (const sum of map.values()) if (sum.trackingMode === "presence") sum.available = 0;
  return map;
}

// ───────────────────────── 內部工具 ─────────────────────────

function alreadyProcessed(s: State, operationGroup: string) {
  if (!/^[0-9a-f-]{36}$/i.test(operationGroup)) throw new AppError("VALIDATION", "操作識別碼格式錯誤");
  return s.transactions.some((t) => t.operationGroup === operationGroup);
}

export function loadIngredient(s: State, id: number): Ingredient {
  const ing = s.ingredients.find((i) => i.id === id && !i.deletedAt);
  if (!ing) throw new AppError("NOT_FOUND", "找不到這項食材，可能已被刪除");
  return ing;
}

function activeBatches(s: State, ingredientId: number) {
  return s.batches.filter((b) => b.ingredientId === ingredientId && b.status === "active").sort((a, b) => a.id - b.id);
}

function bookTotal(batches: Batch[]) {
  return round3(batches.reduce((sum, b) => sum + (b.remainingQuantity ?? 0), 0));
}

export function getUnitRatio(s: State, ingredientId: number, unitConversionId: number | null | undefined) {
  if (!unitConversionId) return 1;
  const c = s.unitConversions.find((x) => x.id === unitConversionId && x.ingredientId === ingredientId);
  if (!c) throw new AppError("VALIDATION", "單位換算設定不存在");
  return c.ratioToBase;
}

function assertPositive(n: unknown, label: string): asserts n is number {
  if (typeof n !== "number" || !Number.isFinite(n) || n <= 0) throw new AppError("VALIDATION", `${label}必須大於 0`);
}

function addTransaction(
  s: State,
  t: Omit<State["transactions"][number], "id" | "createdAt" | "sourceRecipeId" | "purchaseRecordId" | "note"> &
    Partial<Pick<State["transactions"][number], "sourceRecipeId" | "purchaseRecordId" | "note">>,
  lines: { batchId: number; quantityChange: number | null; remainingBefore: number | null; remainingAfter: number | null }[],
) {
  const id = nextId(s, "transactions");
  s.transactions.push({ sourceRecipeId: null, purchaseRecordId: null, note: null, ...t, id, createdAt: now() });
  for (const l of lines) s.transactionBatches.push({ id: nextId(s, "transactionBatches"), transactionId: id, ...l });
  return id;
}

function insertPurchaseBatch(
  s: State,
  args: { ingredient: Ingredient; purchaseDate: string; quantity: number | null; expiryDate: string | null; purchaseRecordId: number | null; operationGroup: string; note?: string | null },
) {
  const { ingredient } = args;
  if (!isValidDate(args.purchaseDate)) throw new AppError("VALIDATION", "購買日期格式錯誤");
  if (args.expiryDate !== null && !isValidDate(args.expiryDate)) throw new AppError("VALIDATION", "保存期限格式錯誤");
  let quantity: number | null = null;
  if (ingredient.trackingMode === "quantity") {
    assertPositive(args.quantity, `「${ingredient.name}」的數量`);
    quantity = round3(args.quantity);
  } else if (args.quantity !== null && args.quantity !== undefined) {
    assertPositive(args.quantity, `「${ingredient.name}」的數量`);
    quantity = round3(args.quantity);
  }
  const before = activeBatches(s, ingredient.id);
  const totalBefore = ingredient.trackingMode === "quantity" ? bookTotal(before) : null;
  const batch: Batch = {
    id: nextId(s, "batches"),
    ingredientId: ingredient.id,
    purchaseRecordId: args.purchaseRecordId,
    purchaseDate: args.purchaseDate,
    purchasedQuantity: quantity,
    remainingQuantity: quantity,
    expiryDate: args.expiryDate,
    status: "active",
    createdAt: now(),
  };
  s.batches.push(batch);
  addTransaction(
    s,
    {
      ingredientId: ingredient.id,
      type: "purchase",
      quantityChange: ingredient.trackingMode === "quantity" ? quantity : null,
      totalBefore,
      totalAfter: totalBefore === null ? null : round3(totalBefore + (quantity ?? 0)),
      purchaseRecordId: args.purchaseRecordId,
      operationGroup: args.operationGroup,
      note: args.note ?? null,
    },
    [{ batchId: batch.id, quantityChange: quantity, remainingBefore: 0, remainingAfter: quantity }],
  );
  return batch;
}

// ───────────────────────── 入庫 ─────────────────────────

export function addStock(
  s: State,
  input: { operationGroup: string; ingredientId: number; purchaseDate: string; quantity: number | null; unitConversionId?: number | null; expiryDate: string | null; note?: string | null },
) {
  if (alreadyProcessed(s, input.operationGroup)) return { duplicate: true as const };
  const ingredient = loadIngredient(s, input.ingredientId);
  const ratio = getUnitRatio(s, ingredient.id, input.unitConversionId);
  const batch = insertPurchaseBatch(s, {
    ingredient,
    purchaseDate: input.purchaseDate,
    quantity: input.quantity === null ? null : round3(input.quantity * ratio),
    expiryDate: input.expiryDate,
    purchaseRecordId: null,
    operationGroup: input.operationGroup,
    note: input.note,
  });
  return { duplicate: false as const, batchId: batch.id };
}

export type PurchaseItemInput = {
  shoppingItemId: number;
  ingredientId?: number | null;
  newIngredient?: { name: string; categoryId: number; trackingMode: Ingredient["trackingMode"]; baseUnit: string | null } | null;
  quantity: number | null;
  unitConversionId?: number | null;
  expiryDate: string | null;
};

export function createIngredientRecord(
  s: State,
  d: { name: string; categoryId: number; trackingMode: Ingredient["trackingMode"]; baseUnit: string | null; minStock?: number | null; notifyWhenOut?: boolean; note?: string | null },
): Ingredient {
  const name = d.name.trim();
  if (!name) throw new AppError("VALIDATION", "食材名稱不可空白");
  if (!s.ingredientCategories.some((c) => c.id === d.categoryId)) throw new AppError("VALIDATION", "分類不存在");
  if (d.trackingMode === "quantity" && !d.baseUnit?.trim()) throw new AppError("VALIDATION", `「${name}」需要設定基本單位`);
  if (s.ingredients.some((i) => !i.deletedAt && i.name === name)) throw new AppError("DUPLICATE_NAME", `已經有名為「${name}」的食材`);
  const ing: Ingredient = {
    id: nextId(s, "ingredients"),
    categoryId: d.categoryId,
    name,
    trackingMode: d.trackingMode,
    baseUnit: d.trackingMode === "quantity" ? d.baseUnit!.trim() : null,
    minStock: d.trackingMode === "quantity" ? (d.minStock ?? null) : null,
    notifyWhenOut: d.trackingMode === "presence" ? !!d.notifyWhenOut : false,
    note: d.note || null,
    deletedAt: null,
    createdAt: now(),
    updatedAt: now(),
  };
  s.ingredients.push(ing);
  return ing;
}

export function completePurchase(s: State, input: { operationGroup: string; purchaseDate: string; items: PurchaseItemInput[] }) {
  if (input.items.length === 0) throw new AppError("VALIDATION", "沒有要入庫的項目");
  if (!isValidDate(input.purchaseDate)) throw new AppError("VALIDATION", "購買日期格式錯誤");
  if (alreadyProcessed(s, input.operationGroup)) return { duplicate: true as const };
  const ids = input.items.map((i) => i.shoppingItemId);
  if (new Set(ids).size !== ids.length) throw new AppError("VALIDATION", "項目重複");
  const rows = ids.map((id) => s.shoppingItems.find((x) => x.id === id));
  if (rows.some((r) => !r)) throw new AppError("NOT_FOUND", "部分購物項目已不存在，請重新整理");
  for (const r of rows) if (r!.status !== "checked") throw new AppError("INVALID_STATE", `「${r!.itemName}」不是已劃掉的狀態，請重新整理`);

  const record = { id: nextId(s, "purchaseRecords"), purchaseDate: input.purchaseDate, createdAt: now() };
  s.purchaseRecords.push(record);
  const batchIds: number[] = [];
  for (const item of input.items) {
    let ingredient: Ingredient;
    if (item.ingredientId) ingredient = loadIngredient(s, item.ingredientId);
    else if (item.newIngredient) ingredient = createIngredientRecord(s, item.newIngredient);
    else throw new AppError("VALIDATION", "每個項目都要連到現有食材或建立新食材");
    const ratio = getUnitRatio(s, ingredient.id, item.unitConversionId);
    const qtyBase = item.quantity === null || item.quantity === undefined ? null : round3(item.quantity * ratio);
    const batch = insertPurchaseBatch(s, {
      ingredient,
      purchaseDate: input.purchaseDate,
      quantity: qtyBase,
      expiryDate: item.expiryDate,
      purchaseRecordId: record.id,
      operationGroup: input.operationGroup,
    });
    batchIds.push(batch.id);
    const row = s.shoppingItems.find((x) => x.id === item.shoppingItemId)!;
    Object.assign(row, {
      status: "purchased",
      ingredientId: ingredient.id,
      itemName: ingredient.name,
      actualQuantity: item.quantity ?? null,
      actualUnitConversionId: item.unitConversionId ?? null,
      purchaseRecordId: record.id,
    });
  }
  return { duplicate: false as const, purchaseRecordId: record.id, batchIds };
}

// ───────────────────────── 扣除 ─────────────────────────

export type UsageInput = {
  operationGroup: string;
  items: { ingredientId: number; quantity: number; unitConversionId?: number | null }[];
  markOutIngredientIds?: number[];
  sourceRecipeId?: number | null;
  note?: string | null;
  today?: string;
};

export function recordUsage(s: State, input: UsageInput) {
  const today = input.today ?? todayFn();
  const markOut = [...new Set(input.markOutIngredientIds ?? [])];
  if (input.items.length === 0 && markOut.length === 0) throw new AppError("VALIDATION", "沒有要扣除的食材");
  if (alreadyProcessed(s, input.operationGroup)) return { duplicate: true as const, transactionIds: [] as number[] };

  const merged = new Map<number, number>();
  for (const it of input.items) {
    assertPositive(it.quantity, "使用數量");
    const ratio = getUnitRatio(s, it.ingredientId, it.unitConversionId);
    merged.set(it.ingredientId, round3((merged.get(it.ingredientId) ?? 0) + it.quantity * ratio));
  }

  const transactionIds: number[] = [];
  for (const [ingredientId, quantity] of merged) {
    const ingredient = loadIngredient(s, ingredientId);
    if (ingredient.trackingMode !== "quantity") throw new AppError("VALIDATION", `「${ingredient.name}」是只記有無的食材，請改用「已用完」`);
    const active = activeBatches(s, ingredientId);
    const usable = sortFefo(active.filter((b) => isUsableBatch(b, today, "quantity")));
    const available = round3(usable.reduce((sum, b) => sum + (b.remainingQuantity ?? 0), 0));
    if (quantity > available + EPS) {
      throw new AppError(
        "INSUFFICIENT_STOCK",
        `「${ingredient.name}」可用庫存只有 ${formatQty(available)} ${ingredient.baseUnit ?? ""}，請修改數量；若實際庫存不同，請先調整庫存`,
        { ingredientId, available, requested: quantity },
      );
    }
    const totalBefore = bookTotal(active);
    let left = quantity;
    const lines: { batchId: number; quantityChange: number; remainingBefore: number; remainingAfter: number }[] = [];
    for (const b of usable) {
      if (left <= EPS) break;
      const before = b.remainingQuantity ?? 0;
      const take = Math.min(left, before);
      const after = round3(before - take);
      b.remainingQuantity = after;
      if (after <= EPS) b.status = "depleted";
      lines.push({ batchId: b.id, quantityChange: -round3(take), remainingBefore: before, remainingAfter: after });
      left = round3(left - take);
    }
    transactionIds.push(
      addTransaction(
        s,
        {
          ingredientId,
          type: "usage",
          quantityChange: -quantity,
          totalBefore,
          totalAfter: round3(totalBefore - quantity),
          sourceRecipeId: input.sourceRecipeId ?? null,
          operationGroup: input.operationGroup,
          note: input.note ?? null,
        },
        lines,
      ),
    );
  }

  for (const ingredientId of markOut) {
    const ingredient = loadIngredient(s, ingredientId);
    const active = activeBatches(s, ingredientId);
    if (active.length === 0) continue;
    const isQty = ingredient.trackingMode === "quantity";
    const totalBefore = isQty ? bookTotal(active) : null;
    const lines = active.map((b) => ({
      batchId: b.id,
      quantityChange: b.remainingQuantity === null ? null : -b.remainingQuantity,
      remainingBefore: b.remainingQuantity,
      remainingAfter: b.remainingQuantity === null ? null : 0,
    }));
    for (const b of active) {
      b.status = "depleted";
      if (b.remainingQuantity !== null) b.remainingQuantity = 0;
    }
    transactionIds.push(
      addTransaction(
        s,
        {
          ingredientId,
          type: "mark_out",
          quantityChange: isQty ? -totalBefore! : null,
          totalBefore,
          totalAfter: isQty ? 0 : null,
          sourceRecipeId: input.sourceRecipeId ?? null,
          operationGroup: input.operationGroup,
          note: input.note ?? null,
        },
        lines,
      ),
    );
  }
  return { duplicate: false as const, transactionIds };
}

function loadActiveBatch(s: State, batchId: number) {
  const b = s.batches.find((x) => x.id === batchId);
  if (!b) throw new AppError("NOT_FOUND", "找不到這個批次");
  if (b.status !== "active") throw new AppError("INVALID_STATE", "這個批次已經用完或丟棄");
  return b;
}

export function consumeFromBatch(s: State, input: { operationGroup: string; batchId: number; quantity: number; note?: string | null }) {
  assertPositive(input.quantity, "使用數量");
  if (alreadyProcessed(s, input.operationGroup)) return { duplicate: true as const };
  const target = loadActiveBatch(s, input.batchId);
  const ingredient = loadIngredient(s, target.ingredientId);
  if (ingredient.trackingMode !== "quantity") throw new AppError("VALIDATION", "只記有無的食材請改用「已用完」");
  const totalBefore = bookTotal(activeBatches(s, ingredient.id));
  const before = target.remainingQuantity ?? 0;
  const qty = round3(input.quantity);
  if (qty > before + EPS) throw new AppError("INSUFFICIENT_STOCK", `這個批次只剩 ${formatQty(before)} ${ingredient.baseUnit ?? ""}`);
  const after = round3(before - qty);
  target.remainingQuantity = after;
  if (after <= EPS) target.status = "depleted";
  addTransaction(
    s,
    { ingredientId: ingredient.id, type: "usage", quantityChange: -qty, totalBefore, totalAfter: round3(totalBefore - qty), operationGroup: input.operationGroup, note: input.note ?? null },
    [{ batchId: target.id, quantityChange: -qty, remainingBefore: before, remainingAfter: after }],
  );
  return { duplicate: false as const };
}

export function discardBatch(s: State, input: { operationGroup: string; batchId: number; note?: string | null }) {
  if (alreadyProcessed(s, input.operationGroup)) return { duplicate: true as const };
  const target = loadActiveBatch(s, input.batchId);
  const ingredient = loadIngredient(s, target.ingredientId);
  const isQty = ingredient.trackingMode === "quantity";
  const totalBefore = isQty ? bookTotal(activeBatches(s, ingredient.id)) : null;
  const rem = target.remainingQuantity;
  target.status = "discarded";
  if (rem !== null) target.remainingQuantity = 0;
  addTransaction(
    s,
    {
      ingredientId: ingredient.id,
      type: "discard",
      quantityChange: isQty ? -(rem ?? 0) : null,
      totalBefore,
      totalAfter: isQty ? round3(totalBefore! - (rem ?? 0)) : null,
      operationGroup: input.operationGroup,
      note: input.note ?? null,
    },
    [{ batchId: target.id, quantityChange: rem === null ? null : -rem, remainingBefore: rem, remainingAfter: rem === null ? null : 0 }],
  );
  return { duplicate: false as const };
}

// ───────────────────────── 購物清單 ─────────────────────────

export type ShoppingConflict = {
  existingId: number;
  itemName: string;
  existingQuantity: number | null;
  existingUnit: string | null;
  incomingQuantity: number | null;
  incomingUnit: string | null;
  mergedQuantity: number | null;
  mergedUnit: string | null;
};

export type AddShoppingResult =
  | { status: "added"; id: number }
  | { status: "merged" | "replaced"; id: number; quantity: number | null; unit: string | null; itemName: string }
  | { status: "conflict"; conflict: ShoppingConflict };

export type AddShoppingInput = {
  ingredientId?: number | null;
  itemName?: string | null;
  quantity?: number | null;
  unitConversionId?: number | null;
  unitText?: string | null;
  sourceType: "manual" | "recipe" | "low_stock";
  sourceRecipeId?: number | null;
  mode: "ask" | "merge" | "replace";
};

function unitLabel(s: State, ingredientId: number | null, conversionId: number | null, unitText: string | null) {
  if (!ingredientId) return unitText;
  if (conversionId) {
    const c = s.unitConversions.find((x) => x.id === conversionId);
    if (c) return c.unitName;
  }
  return s.ingredients.find((i) => i.id === ingredientId)?.baseUnit ?? unitText;
}

/** 同食材已在待購買時詢問「合併」或「更新」；已劃掉的不詢問，直接新增 */
export function addShoppingItem(s: State, input: AddShoppingInput): AddShoppingResult {
  const quantity = input.quantity ?? null;
  if (quantity !== null && (!Number.isFinite(quantity) || quantity <= 0)) throw new AppError("VALIDATION", "數量必須大於 0");
  let itemName = input.itemName?.trim() ?? "";
  let ingredientId: number | null = input.ingredientId ?? null;
  if (ingredientId) {
    itemName = loadIngredient(s, ingredientId).name;
  } else {
    if (!itemName) throw new AppError("VALIDATION", "請輸入項目名稱");
    const ing = s.ingredients.find((i) => !i.deletedAt && i.name === itemName);
    if (ing) ingredientId = ing.id;
  }
  const conversionId = ingredientId ? (input.unitConversionId ?? null) : null;
  const unitText = ingredientId ? null : input.unitText?.trim() || null;
  if (ingredientId && conversionId) getUnitRatio(s, ingredientId, conversionId);

  const existing = s.shoppingItems.find(
    (x) => x.status === "pending" && (ingredientId ? x.ingredientId === ingredientId : x.ingredientId === null && x.itemName === itemName),
  );
  if (!existing) {
    const id = nextId(s, "shoppingItems");
    s.shoppingItems.push({
      id,
      ingredientId,
      itemName,
      plannedQuantity: quantity,
      plannedUnitConversionId: conversionId,
      unitText,
      status: "pending",
      sourceType: input.sourceType,
      sourceRecipeId: input.sourceRecipeId ?? null,
      actualQuantity: null,
      actualUnitConversionId: null,
      purchaseRecordId: null,
      note: null,
      checkedAt: null,
      createdAt: now(),
    });
    return { status: "added", id };
  }

  let mergedQuantity: number | null;
  let mergedConversion = existing.plannedUnitConversionId;
  const exQty = existing.plannedQuantity;
  if (exQty === null) {
    mergedQuantity = quantity;
    mergedConversion = conversionId;
  } else if (quantity === null) {
    mergedQuantity = exQty;
  } else if ((existing.plannedUnitConversionId ?? null) === conversionId || !ingredientId) {
    mergedQuantity = round3(exQty + quantity);
  } else {
    mergedQuantity = round3(exQty * getUnitRatio(s, ingredientId, existing.plannedUnitConversionId) + quantity * getUnitRatio(s, ingredientId, conversionId));
    mergedConversion = null;
  }

  if (input.mode === "ask") {
    return {
      status: "conflict",
      conflict: {
        existingId: existing.id,
        itemName: existing.itemName,
        existingQuantity: exQty,
        existingUnit: unitLabel(s, ingredientId, existing.plannedUnitConversionId, existing.unitText),
        incomingQuantity: quantity,
        incomingUnit: unitLabel(s, ingredientId, conversionId, unitText),
        mergedQuantity,
        mergedUnit: unitLabel(s, ingredientId, mergedConversion, existing.unitText ?? unitText),
      },
    };
  }
  if (input.mode === "merge") {
    existing.plannedQuantity = mergedQuantity;
    existing.plannedUnitConversionId = mergedConversion;
  } else {
    existing.plannedQuantity = quantity;
    existing.plannedUnitConversionId = conversionId;
    existing.unitText = unitText ?? existing.unitText;
  }
  return {
    status: input.mode === "merge" ? "merged" : "replaced",
    id: existing.id,
    itemName: existing.itemName,
    quantity: existing.plannedQuantity,
    unit: unitLabel(s, ingredientId, existing.plannedUnitConversionId, existing.unitText),
  };
}

// ───────────────────────── 第二階段：手動調整、刪除食材、修改期限 ─────────────────────────

/**
 * 手動調整（盤點）：把「可用庫存」調成實際數量。
 *   - 實際比帳面少 → 依先到期先扣的順序扣除可用批次
 *   - 實際比帳面多 → 新增一個「盤點調整」批次（購買日 = 今天，期限可選填）
 * 已過期批次不受影響，請到保存期限頁處理。
 */
export function adjustStock(
  s: State,
  input: { operationGroup: string; ingredientId: number; targetQuantity: number; note: string; expiryDate?: string | null; today?: string },
) {
  const today = input.today ?? todayFn();
  if (!input.note?.trim()) throw new AppError("VALIDATION", "請填寫調整原因");
  if (typeof input.targetQuantity !== "number" || !Number.isFinite(input.targetQuantity) || input.targetQuantity < 0) {
    throw new AppError("VALIDATION", "實際數量不能小於 0");
  }
  if (input.expiryDate && !isValidDate(input.expiryDate)) throw new AppError("VALIDATION", "保存期限格式錯誤");
  if (alreadyProcessed(s, input.operationGroup)) return { duplicate: true as const, change: 0 };
  const ingredient = loadIngredient(s, input.ingredientId);
  if (ingredient.trackingMode !== "quantity") throw new AppError("VALIDATION", "只記有無的食材請用「新增批次」或「標記用完」");

  const active = activeBatches(s, ingredient.id);
  const usable = sortFefo(active.filter((b) => isUsableBatch(b, today, "quantity")));
  const available = round3(usable.reduce((sum, b) => sum + (b.remainingQuantity ?? 0), 0));
  const target = round3(input.targetQuantity);
  const diff = round3(target - available);
  if (Math.abs(diff) <= EPS) throw new AppError("VALIDATION", "實際數量和目前可用庫存相同，不需要調整");
  const totalBefore = bookTotal(active);
  const note = input.note.trim();

  if (diff < 0) {
    let left = -diff;
    const lines: { batchId: number; quantityChange: number; remainingBefore: number; remainingAfter: number }[] = [];
    for (const b of usable) {
      if (left <= EPS) break;
      const before = b.remainingQuantity ?? 0;
      const take = Math.min(left, before);
      const after = round3(before - take);
      b.remainingQuantity = after;
      if (after <= EPS) b.status = "depleted";
      lines.push({ batchId: b.id, quantityChange: -round3(take), remainingBefore: before, remainingAfter: after });
      left = round3(left - take);
    }
    addTransaction(
      s,
      { ingredientId: ingredient.id, type: "adjustment", quantityChange: diff, totalBefore, totalAfter: round3(totalBefore + diff), operationGroup: input.operationGroup, note },
      lines,
    );
  } else {
    const batch: Batch = {
      id: nextId(s, "batches"),
      ingredientId: ingredient.id,
      purchaseRecordId: null,
      purchaseDate: today,
      purchasedQuantity: diff,
      remainingQuantity: diff,
      expiryDate: input.expiryDate || null,
      status: "active",
      createdAt: now(),
    };
    s.batches.push(batch);
    addTransaction(
      s,
      { ingredientId: ingredient.id, type: "adjustment", quantityChange: diff, totalBefore, totalAfter: round3(totalBefore + diff), operationGroup: input.operationGroup, note },
      [{ batchId: batch.id, quantityChange: diff, remainingBefore: 0, remainingAfter: diff }],
    );
  }
  return { duplicate: false as const, change: diff };
}

/**
 * 刪除食材（軟刪除）：
 *   - 還有庫存 → 先寫一筆「刪除食材」異動，把所有使用中批次歸零（標記為丟棄）
 *   - 待購買／已劃掉的購物項目一併移除；已入庫的採買歷史保留
 *   - 食譜仍保留這項食材，顯示為「已不在食材庫」
 */
export function deleteIngredient(s: State, input: { operationGroup: string; ingredientId: number }) {
  if (alreadyProcessed(s, input.operationGroup)) return { duplicate: true as const };
  const ingredient = loadIngredient(s, input.ingredientId);
  const active = activeBatches(s, ingredient.id);
  if (active.length) {
    const isQty = ingredient.trackingMode === "quantity";
    const totalBefore = isQty ? bookTotal(active) : null;
    const lines = active.map((b) => ({
      batchId: b.id,
      quantityChange: b.remainingQuantity === null ? null : -b.remainingQuantity,
      remainingBefore: b.remainingQuantity,
      remainingAfter: b.remainingQuantity === null ? null : 0,
    }));
    for (const b of active) {
      b.status = "discarded";
      if (b.remainingQuantity !== null) b.remainingQuantity = 0;
    }
    addTransaction(
      s,
      { ingredientId: ingredient.id, type: "delete", quantityChange: isQty ? -totalBefore! : null, totalBefore, totalAfter: isQty ? 0 : null, operationGroup: input.operationGroup, note: "刪除食材" },
      lines,
    );
  }
  s.shoppingItems = s.shoppingItems.filter((x) => !(x.ingredientId === ingredient.id && x.status !== "purchased"));
  ingredient.deletedAt = now();
  ingredient.updatedAt = now();
  return { duplicate: false as const, hadStock: active.length > 0 };
}

/** 修改保存期限（例如放進冷凍後延長）。數量不變，但留下一筆 0 數量的調整紀錄，保留修改軌跡。 */
export function updateBatchExpiry(s: State, input: { operationGroup: string; batchId: number; expiryDate: string | null }) {
  if (input.expiryDate !== null && !isValidDate(input.expiryDate)) throw new AppError("VALIDATION", "保存期限格式錯誤");
  if (alreadyProcessed(s, input.operationGroup)) return { duplicate: true as const };
  const target = loadActiveBatch(s, input.batchId);
  const ingredient = loadIngredient(s, target.ingredientId);
  if (target.expiryDate === input.expiryDate) throw new AppError("VALIDATION", "保存期限沒有變更");
  const label = (d: string | null) => (d ? d.replaceAll("-", "/") : "未設定");
  const note = `保存期限 ${label(target.expiryDate)} → ${label(input.expiryDate)}`;
  const isQty = ingredient.trackingMode === "quantity";
  const total = isQty ? bookTotal(activeBatches(s, ingredient.id)) : null;
  target.expiryDate = input.expiryDate;
  addTransaction(
    s,
    { ingredientId: ingredient.id, type: "adjustment", quantityChange: isQty ? 0 : null, totalBefore: total, totalAfter: total, operationGroup: input.operationGroup, note },
    [{ batchId: target.id, quantityChange: isQty ? 0 : null, remainingBefore: target.remainingQuantity, remainingAfter: target.remainingQuantity }],
  );
  return { duplicate: false as const };
}
