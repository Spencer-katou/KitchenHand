/**
 * 第二階段：分類、標籤、設定的管理（純資料操作，搭配 store.mutate 使用）
 */
import { AppError } from "@/lib/errors";
import { nextId, type State } from "./types";

const clean = (name: string, label: string, max: number) => {
  const n = (name ?? "").trim();
  if (!n) throw new AppError("VALIDATION", `${label}名稱不可空白`);
  if (n.length > max) throw new AppError("VALIDATION", `${label}名稱最多 ${max} 個字`);
  return n;
};

/** 依 sortOrder 排好並重新編號（0, 1, 2…） */
function renumber<T extends { sortOrder: number; id: number }>(list: T[]) {
  [...list].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id).forEach((x, i) => (x.sortOrder = i));
}

function move<T extends { sortOrder: number; id: number }>(list: T[], id: number, dir: -1 | 1) {
  renumber(list);
  const sorted = [...list].sort((a, b) => a.sortOrder - b.sortOrder);
  const i = sorted.findIndex((x) => x.id === id);
  const j = i + dir;
  if (i < 0) throw new AppError("NOT_FOUND", "找不到這個分類");
  if (j < 0 || j >= sorted.length) return;
  [sorted[i].sortOrder, sorted[j].sortOrder] = [sorted[j].sortOrder, sorted[i].sortOrder];
}

// ───────────── 食譜分類 ─────────────

export function addRecipeCategory(s: State, name: string) {
  const n = clean(name, "分類", 50);
  if (s.recipeCategories.some((c) => c.name === n)) throw new AppError("DUPLICATE_NAME", `已經有「${n}」這個分類`);
  const id = nextId(s, "recipeCategories");
  s.recipeCategories.push({ id, name: n, sortOrder: Math.max(-1, ...s.recipeCategories.map((c) => c.sortOrder)) + 1 });
  return { id };
}

export function renameRecipeCategory(s: State, id: number, name: string) {
  const n = clean(name, "分類", 50);
  const c = s.recipeCategories.find((x) => x.id === id);
  if (!c) throw new AppError("NOT_FOUND", "找不到這個分類");
  if (s.recipeCategories.some((x) => x.id !== id && x.name === n)) throw new AppError("DUPLICATE_NAME", `已經有「${n}」這個分類`);
  c.name = n;
  return { id };
}

/** 刪除食譜分類：其中的食譜改為「未分類」 */
export function deleteRecipeCategory(s: State, id: number) {
  if (!s.recipeCategories.some((x) => x.id === id)) throw new AppError("NOT_FOUND", "找不到這個分類");
  let moved = 0;
  for (const r of s.recipes) if (r.categoryId === id) (r.categoryId = null), moved++;
  s.recipeCategories = s.recipeCategories.filter((x) => x.id !== id);
  return { moved };
}

export const moveRecipeCategory = (s: State, id: number, dir: -1 | 1) => move(s.recipeCategories, id, dir);

// ───────────── 食材分類 ─────────────

export function addIngredientCategory(s: State, name: string) {
  const n = clean(name, "分類", 50);
  if (s.ingredientCategories.some((c) => c.name === n)) throw new AppError("DUPLICATE_NAME", `已經有「${n}」這個分類`);
  const id = nextId(s, "ingredientCategories");
  // 新分類放在「其他」前面
  const fallback = s.ingredientCategories.find((c) => c.isFallback);
  const order = fallback ? fallback.sortOrder : s.ingredientCategories.length;
  for (const c of s.ingredientCategories) if (c.sortOrder >= order) c.sortOrder++;
  s.ingredientCategories.push({ id, name: n, isFallback: false, sortOrder: order });
  renumber(s.ingredientCategories);
  return { id };
}

export function renameIngredientCategory(s: State, id: number, name: string) {
  const n = clean(name, "分類", 50);
  const c = s.ingredientCategories.find((x) => x.id === id);
  if (!c) throw new AppError("NOT_FOUND", "找不到這個分類");
  if (s.ingredientCategories.some((x) => x.id !== id && x.name === n)) throw new AppError("DUPLICATE_NAME", `已經有「${n}」這個分類`);
  c.name = n;
  return { id };
}

/** 刪除食材分類：其中的食材移到「其他」；「其他」本身不能刪除 */
export function deleteIngredientCategory(s: State, id: number) {
  const c = s.ingredientCategories.find((x) => x.id === id);
  if (!c) throw new AppError("NOT_FOUND", "找不到這個分類");
  if (c.isFallback) throw new AppError("INVALID_STATE", `「${c.name}」是預設的歸類分類，不能刪除`);
  const fallback = s.ingredientCategories.find((x) => x.isFallback);
  if (!fallback) throw new AppError("INVALID_STATE", "找不到「其他」分類");
  let moved = 0;
  for (const i of s.ingredients) if (i.categoryId === id) (i.categoryId = fallback.id), moved++;
  s.ingredientCategories = s.ingredientCategories.filter((x) => x.id !== id);
  renumber(s.ingredientCategories);
  return { moved, fallbackName: fallback.name };
}

export const moveIngredientCategory = (s: State, id: number, dir: -1 | 1) => move(s.ingredientCategories, id, dir);

// ───────────── 標籤 ─────────────

/** 設定食譜的標籤（以名稱指定，不存在的標籤自動建立） */
export function setRecipeTags(s: State, recipeId: number, names: string[]) {
  const wanted = [...new Set(names.map((n) => clean(n, "標籤", 30)))];
  const ids = wanted.map((n) => {
    const t = s.tags.find((x) => x.name === n);
    if (t) return t.id;
    const id = nextId(s, "tags");
    s.tags.push({ id, name: n });
    return id;
  });
  s.recipeTags = s.recipeTags.filter((rt) => rt.recipeId !== recipeId).concat(ids.map((tagId) => ({ recipeId, tagId })));
}

export function renameTag(s: State, id: number, name: string) {
  const n = clean(name, "標籤", 30);
  const t = s.tags.find((x) => x.id === id);
  if (!t) throw new AppError("NOT_FOUND", "找不到這個標籤");
  if (s.tags.some((x) => x.id !== id && x.name === n)) throw new AppError("DUPLICATE_NAME", `已經有「${n}」這個標籤`);
  t.name = n;
  return { id };
}

/** 刪除標籤：從所有食譜移除 */
export function deleteTag(s: State, id: number) {
  if (!s.tags.some((x) => x.id === id)) throw new AppError("NOT_FOUND", "找不到這個標籤");
  const used = s.recipeTags.filter((rt) => rt.tagId === id).length;
  s.recipeTags = s.recipeTags.filter((rt) => rt.tagId !== id);
  s.tags = s.tags.filter((x) => x.id !== id);
  return { used };
}

// ───────────── 設定 ─────────────

export function updateSettings(s: State, input: { expiryWarningDays: number }) {
  const d = input.expiryWarningDays;
  if (!Number.isInteger(d) || d < 1 || d > 30) throw new AppError("VALIDATION", "即將到期天數請輸入 1 到 30 的整數");
  s.settings.expiryWarningDays = d;
  return { expiryWarningDays: d };
}
