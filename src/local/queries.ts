/** 頁面讀取用的查詢（從記憶體中的資料計算） */
import { addDays, APP_TIMEZONE, today as todayFn } from "@/lib/dates";
import { round3 } from "@/lib/num";
import { getStockSummaries, type StockSummary } from "./engine";
import type { Ingredient, State } from "./types";

export type { StockSummary };
export type UnitOption = { id: number | null; name: string; ratio: number };
export type IngredientOption = { id: number; name: string; trackingMode: "quantity" | "presence"; baseUnit: string | null; units: UnitOption[] };

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "zh-Hant");

export function listIngredientOptions(s: State): IngredientOption[] {
  return s.ingredients
    .filter((i) => !i.deletedAt)
    .sort(byName)
    .map((r) => ({
      id: r.id,
      name: r.name,
      trackingMode: r.trackingMode,
      baseUnit: r.baseUnit,
      units:
        r.trackingMode === "quantity"
          ? [
              { id: null, name: r.baseUnit ?? "", ratio: 1 },
              ...s.unitConversions.filter((c) => c.ingredientId === r.id).map((c) => ({ id: c.id, name: c.unitName, ratio: c.ratioToBase })),
            ]
          : [],
    }));
}

export function listIngredientCategories(s: State) {
  return [...s.ingredientCategories].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
}

export function listRecipeCategories(s: State) {
  return [...s.recipeCategories].sort((a, b) => a.sortOrder - b.sortOrder || byName(a, b));
}

function pendingShoppingIngredientIds(s: State) {
  return new Set(s.shoppingItems.filter((x) => x.status === "pending" && x.ingredientId).map((x) => x.ingredientId!));
}

// ───────────── 庫存 ─────────────

export type IngredientListRow = {
  id: number;
  name: string;
  categoryId: number;
  trackingMode: "quantity" | "presence";
  baseUnit: string | null;
  minStock: number | null;
  notifyWhenOut: boolean;
  stock: StockSummary;
  isLow: boolean;
  expiringSoon: boolean;
  inShoppingList: boolean;
};

function isLowStock(ing: Pick<Ingredient, "trackingMode" | "minStock" | "notifyWhenOut">, st: StockSummary) {
  if (ing.trackingMode === "quantity") return ing.minStock !== null && st.available < ing.minStock;
  return ing.notifyWhenOut && !st.hasAvailable;
}

export function listIngredientsWithStock(s: State, opts: { q?: string; categoryId?: number; filter?: "low" | "expired" } = {}): IngredientListRow[] {
  const today = todayFn();
  const soonLimit = addDays(today, s.settings.expiryWarningDays);
  const q = opts.q?.trim().toLowerCase();
  const rows = s.ingredients
    .filter((i) => !i.deletedAt && (!q || i.name.toLowerCase().includes(q)) && (!opts.categoryId || i.categoryId === opts.categoryId))
    .sort(byName);
  const stock = getStockSummaries(s, { ingredientIds: rows.map((r) => r.id), today });
  const inList = pendingShoppingIngredientIds(s);
  let list = rows.map((r) => {
    const st = stock.get(r.id)!;
    return {
      id: r.id,
      name: r.name,
      categoryId: r.categoryId,
      trackingMode: r.trackingMode,
      baseUnit: r.baseUnit,
      minStock: r.minStock,
      notifyWhenOut: r.notifyWhenOut,
      stock: st,
      isLow: isLowStock(r, st),
      expiringSoon: !!st.nearestExpiry && st.nearestExpiry <= soonLimit,
      inShoppingList: inList.has(r.id),
    };
  });
  if (opts.filter === "low") list = list.filter((r) => r.isLow);
  if (opts.filter === "expired") list = list.filter((r) => r.stock.expiredBatchCount > 0);
  return list;
}

export function getIngredientDetail(s: State, id: number) {
  const ing = s.ingredients.find((i) => i.id === id && !i.deletedAt);
  if (!ing) return null;
  const today = todayFn();
  const category = s.ingredientCategories.find((c) => c.id === ing.categoryId);
  const stock = getStockSummaries(s, { ingredientIds: [id], today }).get(id)!;
  const batches = s.batches
    .filter((b) => b.ingredientId === id)
    .sort((a, b) => {
      if (a.expiryDate !== b.expiryDate) {
        if (a.expiryDate === null) return 1;
        if (b.expiryDate === null) return -1;
        return a.expiryDate < b.expiryDate ? -1 : 1;
      }
      return a.purchaseDate.localeCompare(b.purchaseDate) || a.id - b.id;
    });
  const transactions = s.transactions
    .filter((t) => t.ingredientId === id)
    .sort((a, b) => b.id - a.id)
    .slice(0, 10)
    .map((t) => ({ ...t, recipeName: t.sourceRecipeId ? (s.recipes.find((r) => r.id === t.sourceRecipeId)?.name ?? null) : null }));
  const usedIds = new Set(s.recipeIngredients.filter((ri) => ri.ingredientId === id).map((ri) => ri.recipeId));
  const usedIn = s.recipes.filter((r) => usedIds.has(r.id)).map((r) => ({ id: r.id, name: r.name }));
  return { ingredient: ing, category, stock, batches, transactions, usedIn, inShoppingList: pendingShoppingIngredientIds(s).has(id), today, isLow: isLowStock(ing, stock) };
}

// ───────────── 到期 ─────────────

export function getExpiryBuckets(s: State) {
  const today = todayFn();
  const days = s.settings.expiryWarningDays;
  const soonLimit = addDays(today, days);
  const all = s.batches
    .map((b) => ({ b, ing: s.ingredients.find((i) => i.id === b.ingredientId)! }))
    .filter(
      ({ b, ing }) =>
        ing &&
        !ing.deletedAt &&
        b.status === "active" &&
        b.expiryDate !== null &&
        b.expiryDate <= soonLimit &&
        (ing.trackingMode === "presence" || (b.remainingQuantity ?? 0) > 0),
    )
    .map(({ b, ing }) => ({
      batchId: b.id,
      ingredientId: ing.id,
      name: ing.name,
      trackingMode: ing.trackingMode,
      baseUnit: ing.baseUnit,
      remaining: b.remainingQuantity,
      expiryDate: b.expiryDate as string,
      purchaseDate: b.purchaseDate,
    }))
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate) || byName(a, b));
  return {
    today,
    warningDays: days,
    expired: all.filter((r) => r.expiryDate < today),
    today_: all.filter((r) => r.expiryDate === today),
    soon: all.filter((r) => r.expiryDate > today),
  };
}

// ───────────── 食譜 ─────────────

export function recipeTagNames(s: State, recipeId: number): string[] {
  return s.recipeTags
    .filter((rt) => rt.recipeId === recipeId)
    .map((rt) => s.tags.find((t) => t.id === rt.tagId)?.name)
    .filter((n): n is string => !!n)
    .sort((a, b) => a.localeCompare(b, "zh-Hant"));
}

/** 標籤與使用次數 */
export function listTags(s: State) {
  return s.tags
    .map((t) => ({ ...t, count: s.recipeTags.filter((rt) => rt.tagId === t.id).length }))
    .sort(byName);
}

/** 分類與其中的項目數（分類管理頁） */
export function listCategoriesWithCounts(s: State) {
  return {
    recipe: listRecipeCategories(s).map((c) => ({ ...c, count: s.recipes.filter((r) => r.categoryId === c.id).length, isFallback: false })),
    ingredient: listIngredientCategories(s).map((c) => ({ ...c, count: s.ingredients.filter((i) => !i.deletedAt && i.categoryId === c.id).length })),
  };
}

export function listRecipes(s: State, opts: { q?: string; categoryId?: number; tagIds?: number[] } = {}) {
  const q = opts.q?.trim().toLowerCase();
  const tagIds = opts.tagIds ?? [];
  const hasAllTags = (rid: number) => tagIds.every((tid) => s.recipeTags.some((rt) => rt.recipeId === rid && rt.tagId === tid));
  return s.recipes
    .filter((r) => (!q || r.name.toLowerCase().includes(q)) && (!opts.categoryId || r.categoryId === opts.categoryId) && hasAllTags(r.id))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id)
    .map((r) => ({
      id: r.id,
      name: r.name,
      servings: r.servings,
      imageUrl: r.imageUrl,
      categoryName: s.recipeCategories.find((c) => c.id === r.categoryId)?.name ?? null,
      createdAt: r.createdAt,
      ingredientCount: s.recipeIngredients.filter((ri) => ri.recipeId === r.id).length,
      tags: recipeTagNames(s, r.id),
    }));
}

export function getRecipeForEdit(s: State, id: number) {
  const recipe = s.recipes.find((r) => r.id === id);
  if (!recipe) return null;
  const ingredients = s.recipeIngredients.filter((ri) => ri.recipeId === id).sort((a, b) => a.sortOrder - b.sortOrder);
  const steps = s.recipeSteps
    .filter((st) => st.recipeId === id)
    .sort((a, b) => a.stepNo - b.stepNo)
    .map((st) => ({ ...st, timers: s.stepTimers.filter((t) => t.stepId === st.id).sort((a, b) => a.sortOrder - b.sortOrder) }));
  return { recipe, ingredients, steps, tags: recipeTagNames(s, id) };
}

export type RecipeIngredientView = {
  id: number;
  ingredientId: number;
  name: string;
  trackingMode: "quantity" | "presence";
  quantity: number | null;
  unitConversionId: number | null;
  unitName: string | null;
  ratio: number;
  displayText: string | null;
  prepNote: string | null;
  available: number;
  hasAvailable: boolean;
  expiredQuantity: number;
  inShoppingList: boolean;
};

export function getRecipeDetail(s: State, id: number) {
  const data = getRecipeForEdit(s, id);
  if (!data) return null;
  const ingIds = data.ingredients.map((i) => i.ingredientId);
  const stock = getStockSummaries(s, { ingredientIds: ingIds });
  const inList = pendingShoppingIngredientIds(s);
  const views: RecipeIngredientView[] = data.ingredients.map((ri) => {
    const ing = s.ingredients.find((x) => x.id === ri.ingredientId)!;
    const conv = s.unitConversions.find((c) => c.id === ri.unitConversionId);
    const st = stock.get(ri.ingredientId);
    return {
      id: ri.id,
      ingredientId: ri.ingredientId,
      name: ing.name + (ing.deletedAt ? "（已不在食材庫）" : ""),
      trackingMode: ing.trackingMode,
      quantity: ri.quantity,
      unitConversionId: ri.unitConversionId,
      unitName: conv?.unitName ?? ing.baseUnit,
      ratio: conv?.ratioToBase ?? 1,
      displayText: ri.displayText,
      prepNote: ri.prepNote,
      available: st?.available ?? 0,
      hasAvailable: st?.hasAvailable ?? false,
      expiredQuantity: st?.expiredQuantity ?? 0,
      inShoppingList: inList.has(ri.ingredientId),
    };
  });
  const categoryName = s.recipeCategories.find((c) => c.id === data.recipe.categoryId)?.name ?? null;
  return { recipe: data.recipe, categoryName, ingredients: views, steps: data.steps, tags: data.tags };
}

// ───────────── 購物清單 ─────────────

export function getShoppingList(s: State) {
  return [...s.shoppingItems]
    .sort((a, b) => b.id - a.id)
    .map((item) => {
      const ing = item.ingredientId ? s.ingredients.find((i) => i.id === item.ingredientId) : undefined;
      const conv = s.unitConversions.find((c) => c.id === item.plannedUnitConversionId);
      return {
        ...item,
        recipeName: item.sourceRecipeId ? (s.recipes.find((r) => r.id === item.sourceRecipeId)?.name ?? null) : null,
        trackingMode: ing?.trackingMode ?? null,
        unitLabel: item.ingredientId ? (conv?.unitName ?? ing?.baseUnit ?? null) : item.unitText,
        purchaseDate: item.purchaseRecordId ? (s.purchaseRecords.find((p) => p.id === item.purchaseRecordId)?.purchaseDate ?? null) : null,
      };
    });
}
export type ShoppingRow = ReturnType<typeof getShoppingList>[number];

// ───────────── 首頁 ─────────────

export function getDashboard(s: State) {
  const expiry = getExpiryBuckets(s);
  const ingList = listIngredientsWithStock(s);
  const low = ingList
    .filter((r) => r.isLow)
    .map((r) => ({
      ...r,
      suggestedQuantity: r.trackingMode === "quantity" && r.minStock !== null ? round3(Math.max(r.minStock - r.stock.available, 0)) || null : null,
    }));
  const count = (st: string) => s.shoppingItems.filter((x) => x.status === st).length;
  return {
    expiry: { expired: expiry.expired.length, today: expiry.today_.length, soon: expiry.soon.length },
    low,
    ingredientCount: ingList.length,
    recipeCount: s.recipes.length,
    recentRecipes: [...s.recipes].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id).slice(0, 3).map((r) => ({ id: r.id, name: r.name })),
    shopping: { pending: count("pending"), checked: count("checked") },
  };
}

// ───────────── 庫存異動紀錄 ─────────────

export const TRANSACTION_TYPE_LABEL: Record<string, string> = {
  purchase: "購買新增",
  usage: "食材使用",
  adjustment: "手動調整",
  discard: "丟棄",
  mark_out: "標記用完",
  delete: "刪除食材",
};

/** 依時區取得紀錄的日期（YYYY-MM-DD），日期篩選用 */
export function localDate(iso: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: APP_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}

export type TransactionFilter = { ingredientId?: number; type?: string; from?: string; to?: string };

/**
 * 異動紀錄，依時間由新到舊；同一次操作（同一個 operationGroup）的紀錄合成一組，
 * 例如「記錄料理用量：日式咖哩（5 項）」。
 */
export function getTransactionLog(s: State, f: TransactionFilter = {}) {
  const ingName = (id: number) => {
    const i = s.ingredients.find((x) => x.id === id);
    return i ? i.name + (i.deletedAt ? "（已刪除）" : "") : "（未知食材）";
  };
  const unitOf = (id: number) => s.ingredients.find((x) => x.id === id)?.baseUnit ?? null;
  const rows = s.transactions
    .filter(
      (t) =>
        (!f.ingredientId || t.ingredientId === f.ingredientId) &&
        (!f.type || t.type === f.type) &&
        (!f.from || localDate(t.createdAt) >= f.from) &&
        (!f.to || localDate(t.createdAt) <= f.to),
    )
    .sort((a, b) => b.id - a.id)
    .map((t) => ({
      ...t,
      ingredientName: ingName(t.ingredientId),
      unit: unitOf(t.ingredientId),
      recipeName: t.sourceRecipeId ? (s.recipes.find((r) => r.id === t.sourceRecipeId)?.name ?? null) : null,
      batches: s.transactionBatches
        .filter((l) => l.transactionId === t.id)
        .map((l) => {
          const b = s.batches.find((x) => x.id === l.batchId);
          return { ...l, purchaseDate: b?.purchaseDate ?? null, expiryDate: b?.expiryDate ?? null };
        }),
    }));

  type Row = (typeof rows)[number];
  const groups: { key: string; label: string; createdAt: string; items: Row[] }[] = [];
  for (const r of rows) {
    const last = groups.at(-1);
    if (last && last.key === r.operationGroup) last.items.push(r);
    else groups.push({ key: r.operationGroup, label: "", createdAt: r.createdAt, items: [r] });
  }
  for (const g of groups) g.label = groupLabel(g.items);
  return { groups, total: rows.length };
}

function groupLabel(items: { type: string; purchaseRecordId: number | null; recipeName: string | null; note: string | null }[]) {
  const first = items.find((i) => i.type === "usage") ?? items[0];
  switch (first.type) {
    case "purchase":
      return first.purchaseRecordId ? "完成採買" : "新增庫存";
    case "usage":
      return first.recipeName ? `記錄料理用量：${first.recipeName}` : "記錄使用";
    case "adjustment":
      return first.note?.startsWith("保存期限") ? "修改保存期限" : "手動調整";
    default:
      return TRANSACTION_TYPE_LABEL[first.type] ?? first.type;
  }
}
