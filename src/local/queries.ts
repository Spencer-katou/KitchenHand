/** 頁面讀取用的查詢（從記憶體中的資料計算） */
import { addDays, today as todayFn } from "@/lib/dates";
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

export function listRecipes(s: State, opts: { q?: string; categoryId?: number } = {}) {
  const q = opts.q?.trim().toLowerCase();
  return s.recipes
    .filter((r) => (!q || r.name.toLowerCase().includes(q)) && (!opts.categoryId || r.categoryId === opts.categoryId))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id)
    .map((r) => ({
      id: r.id,
      name: r.name,
      servings: r.servings,
      imageUrl: r.imageUrl,
      categoryName: s.recipeCategories.find((c) => c.id === r.categoryId)?.name ?? null,
      createdAt: r.createdAt,
      ingredientCount: s.recipeIngredients.filter((ri) => ri.recipeId === r.id).length,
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
  return { recipe, ingredients, steps };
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
  return { recipe: data.recipe, categoryName, ingredients: views, steps: data.steps };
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
