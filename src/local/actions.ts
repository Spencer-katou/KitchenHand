/**
 * 前端唯一能修改資料的地方。函式名稱與伺服器版的 Server Actions 相同，
 * 回傳 { ok, data } 或 { ok: false, error }，畫面元件不需要知道資料存在哪裡。
 */
import { z } from "zod";
import { AppError, runAction } from "@/lib/errors";
import { round3 } from "@/lib/num";
import {
  addShoppingItem,
  addStock,
  adjustStock,
  completePurchase,
  consumeFromBatch,
  createIngredientRecord,
  deleteIngredient,
  discardBatch,
  loadIngredient,
  recordUsage,
  updateBatchExpiry,
} from "./engine";
import { cleanupImages } from "./images";
import * as M from "./manage";
import { getState, mutate } from "./store";
import { nextId, type State } from "./types";

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const uuid = z.string().uuid();
const positive = z.number().finite().positive();
const now = () => new Date().toISOString();

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const r = schema.safeParse(input);
  if (!r.success) throw new AppError("VALIDATION", "輸入資料格式不正確：" + r.error.issues.map((i) => i.path.join(".") + " " + i.message).join("；"));
  return r.data;
}

// ───────────── 食材 ─────────────

const ingredientSchema = z.object({
  name: z.string().trim().min(1, "請輸入名稱").max(50),
  categoryId: z.number().int(),
  trackingMode: z.enum(["quantity", "presence"]),
  baseUnit: z.string().trim().max(20).nullable(),
  minStock: z.number().finite().min(0).nullable(),
  notifyWhenOut: z.boolean(),
  note: z.string().max(2000).nullable(),
});

export async function createIngredientAction(input: unknown) {
  return runAction(async () => {
    const { ingredient, initialStock } = parse(
      z.object({
        ingredient: ingredientSchema,
        initialStock: z.object({ operationGroup: uuid, quantity: positive.nullable(), purchaseDate: dateStr, expiryDate: dateStr.nullable() }).nullable().optional(),
      }),
      input,
    );
    return mutate((s) => {
      const created = createIngredientRecord(s, ingredient);
      if (initialStock) {
        addStock(s, { ...initialStock, ingredientId: created.id });
      }
      return {
        id: created.id,
        name: created.name,
        trackingMode: created.trackingMode,
        baseUnit: created.baseUnit,
        units: created.trackingMode === "quantity" ? [{ id: null, name: created.baseUnit ?? "", ratio: 1 }] : [],
      };
    });
  });
}

export async function updateIngredientAction(id: number, input: unknown) {
  return runAction(async () => {
    const data = parse(ingredientSchema, input);
    return mutate((s) => {
      const current = loadIngredient(s, id);
      if (!s.ingredientCategories.some((c) => c.id === data.categoryId)) throw new AppError("VALIDATION", "分類不存在");
      const hasBatch = s.batches.some((b) => b.ingredientId === id);
      if (hasBatch && (data.trackingMode !== current.trackingMode || (data.baseUnit || null) !== current.baseUnit)) {
        throw new AppError("INVALID_STATE", "已經有庫存紀錄的食材，不能修改追蹤方式或基本單位");
      }
      if (data.trackingMode === "quantity" && !data.baseUnit) throw new AppError("VALIDATION", "計量食材需要設定基本單位");
      if (s.ingredients.some((i) => !i.deletedAt && i.id !== id && i.name === data.name)) throw new AppError("DUPLICATE_NAME", "已經有同名的食材");
      Object.assign(current, {
        ...data,
        baseUnit: data.baseUnit || null,
        minStock: data.trackingMode === "quantity" ? data.minStock : null,
        notifyWhenOut: data.trackingMode === "presence" ? data.notifyWhenOut : false,
        note: data.note || null,
        updatedAt: now(),
      });
      return { id };
    });
  });
}

export async function addStockAction(input: unknown) {
  return runAction(async () => {
    const d = parse(
      z.object({
        operationGroup: uuid,
        ingredientId: z.number().int(),
        quantity: positive.nullable(),
        unitConversionId: z.number().int().nullable().optional(),
        purchaseDate: dateStr,
        expiryDate: dateStr.nullable(),
      }),
      input,
    );
    const r = await mutate((s) => addStock(s, d));
    return { duplicate: r.duplicate };
  });
}

export async function recordUsageAction(input: unknown) {
  return runAction(async () => {
    const d = parse(
      z.object({
        operationGroup: uuid,
        items: z.array(z.object({ ingredientId: z.number().int(), quantity: positive, unitConversionId: z.number().int().nullable().optional() })),
        markOutIngredientIds: z.array(z.number().int()).optional(),
        sourceRecipeId: z.number().int().nullable().optional(),
        note: z.string().max(200).nullable().optional(),
      }),
      input,
    );
    const r = await mutate((s) => recordUsage(s, d));
    return { duplicate: r.duplicate, count: r.transactionIds.length };
  });
}

export async function consumeFromBatchAction(input: unknown) {
  return runAction(async () => {
    const d = parse(z.object({ operationGroup: uuid, batchId: z.number().int(), quantity: positive }), input);
    const r = await mutate((s) => consumeFromBatch(s, d));
    return { duplicate: r.duplicate };
  });
}

export async function discardBatchAction(input: unknown) {
  return runAction(async () => {
    const d = parse(z.object({ operationGroup: uuid, batchId: z.number().int() }), input);
    const r = await mutate((s) => discardBatch(s, d));
    return { duplicate: r.duplicate };
  });
}

// ───────────── 購物清單 ─────────────

export async function addShoppingItemAction(input: unknown) {
  return runAction(async () => {
    const d = parse(
      z.object({
        ingredientId: z.number().int().nullable().optional(),
        itemName: z.string().max(50).nullable().optional(),
        quantity: z.number().finite().positive().nullable().optional(),
        unitConversionId: z.number().int().nullable().optional(),
        unitText: z.string().max(20).nullable().optional(),
        sourceType: z.enum(["manual", "recipe", "low_stock"]),
        sourceRecipeId: z.number().int().nullable().optional(),
        mode: z.enum(["ask", "merge", "replace"]),
      }),
      input,
    );
    if (d.mode === "ask") {
      // 只詢問時不需要存檔：先在副本上試算
      const probe = structuredClone(getState()!);
      const r = addShoppingItem(probe, d);
      if (r.status === "conflict") return r;
    }
    return mutate((s) => addShoppingItem(s, d));
  });
}

function ownedItem(s: State, id: number) {
  const row = s.shoppingItems.find((x) => x.id === id);
  if (!row) throw new AppError("NOT_FOUND", "找不到這個項目，請重新整理");
  if (row.status === "purchased") throw new AppError("INVALID_STATE", "已入庫的項目不能修改");
  return row;
}

export async function toggleShoppingItemAction(id: number, checked: boolean) {
  return runAction(() =>
    mutate((s) => {
      const row = ownedItem(s, id);
      row.status = checked ? "checked" : "pending";
      row.checkedAt = checked ? now() : null;
      return { id };
    }),
  );
}

export async function updateShoppingQuantityAction(id: number, quantity: number | null) {
  return runAction(() =>
    mutate((s) => {
      const row = ownedItem(s, id);
      if (quantity !== null && (!Number.isFinite(quantity) || quantity <= 0)) throw new AppError("VALIDATION", "數量必須大於 0");
      row.plannedQuantity = quantity === null ? null : round3(quantity);
      return { id };
    }),
  );
}

export async function deleteShoppingItemAction(id: number) {
  return runAction(() =>
    mutate((s) => {
      ownedItem(s, id);
      s.shoppingItems = s.shoppingItems.filter((x) => x.id !== id);
      return { id };
    }),
  );
}

export async function completePurchaseAction(input: unknown) {
  return runAction(async () => {
    const d = parse(
      z.object({
        operationGroup: uuid,
        purchaseDate: dateStr,
        items: z
          .array(
            z.object({
              shoppingItemId: z.number().int(),
              ingredientId: z.number().int().nullable().optional(),
              newIngredient: z
                .object({ name: z.string().trim().min(1).max(50), categoryId: z.number().int(), trackingMode: z.enum(["quantity", "presence"]), baseUnit: z.string().trim().max(20).nullable() })
                .nullable()
                .optional(),
              quantity: positive.nullable(),
              unitConversionId: z.number().int().nullable().optional(),
              expiryDate: dateStr.nullable(),
            }),
          )
          .min(1),
      }),
      input,
    );
    const r = await mutate((s) => completePurchase(s, d));
    return { duplicate: r.duplicate, count: d.items.length };
  });
}

export async function uncheckShoppingItemsAction(ids: number[]) {
  return runAction(() =>
    mutate((s) => {
      for (const row of s.shoppingItems) {
        if (ids.includes(row.id) && row.status === "checked") {
          row.status = "pending";
          row.checkedAt = null;
        }
      }
      return { count: ids.length };
    }),
  );
}

// ───────────── 食譜 ─────────────

const imageRef = z.string().regex(/^idb:[0-9a-f-]{36}$/).nullable().optional();

const recipeSchema = z.object({
  name: z.string().trim().min(1, "請輸入料理名稱").max(100),
  imageUrl: imageRef,
  tags: z.array(z.string().trim().min(1).max(30, "標籤最多 30 個字")).max(20, "標籤最多 20 個").optional(),
  servings: z.number().finite().positive("份量必須大於 0").max(9999),
  categoryId: z.number().int().nullable(),
  newCategoryName: z.string().trim().max(50).nullable().optional(),
  note: z.string().max(5000).nullable(),
  ingredients: z.array(
    z.object({
      ingredientId: z.number().int(),
      quantity: z.number().finite().positive().nullable(),
      unitConversionId: z.number().int().nullable(),
      displayText: z.string().trim().max(30).nullable(),
      prepNote: z.string().trim().max(100).nullable(),
    }),
  ),
  steps: z.array(
    z.object({
      content: z.string().trim().min(1, "步驟內容不可空白"),
      imageUrl: imageRef,
      timers: z.array(
        z.object({
          label: z.string().trim().min(1, "請輸入計時器名稱").max(50),
          temperature: z.number().finite().nullable(),
          durationSeconds: z.number().int().positive("計時器時間必須大於 0").max(24 * 3600),
        }),
      ),
    }),
  ),
});

export async function saveRecipeAction(recipeId: number | null, input: unknown) {
  return runAction(async () => {
    const parsed = recipeSchema.safeParse(input);
    if (!parsed.success) throw new AppError("VALIDATION", parsed.error.issues[0]?.message ?? "輸入資料格式不正確");
    const d = parsed.data;
    return mutate((s) => {
      for (const ri of d.ingredients) {
        const ing = s.ingredients.find((x) => x.id === ri.ingredientId);
        if (!ing) throw new AppError("VALIDATION", "部分食材不存在，請重新選擇");
        if (ing.trackingMode === "quantity" && !ri.quantity) throw new AppError("VALIDATION", `請輸入「${ing.name}」的數量`);
        if (ri.unitConversionId && !s.unitConversions.some((c) => c.id === ri.unitConversionId && c.ingredientId === ing.id)) {
          throw new AppError("VALIDATION", `「${ing.name}」的單位設定不正確`);
        }
      }
      let categoryId = d.categoryId;
      if (d.newCategoryName) {
        const existing = s.recipeCategories.find((c) => c.name === d.newCategoryName);
        if (existing) categoryId = existing.id;
        else {
          categoryId = nextId(s, "recipeCategories");
          s.recipeCategories.push({ id: categoryId, name: d.newCategoryName, sortOrder: 0 });
        }
      } else if (categoryId && !s.recipeCategories.some((c) => c.id === categoryId)) {
        throw new AppError("VALIDATION", "分類不存在");
      }

      let rid: number;
      const base = { name: d.name, servings: d.servings, categoryId, note: d.note || null, imageUrl: d.imageUrl ?? null };
      if (recipeId) {
        const cur = s.recipes.find((r) => r.id === recipeId);
        if (!cur) throw new AppError("NOT_FOUND", "找不到這道食譜");
        Object.assign(cur, base, { updatedAt: now() });
        removeRecipeChildren(s, recipeId);
        rid = recipeId;
      } else {
        rid = nextId(s, "recipes");
        s.recipes.push({ id: rid, createdAt: now(), updatedAt: now(), ...base });
      }
      d.ingredients.forEach((ri, i) => {
        const ing = s.ingredients.find((x) => x.id === ri.ingredientId)!;
        const isQty = ing.trackingMode === "quantity";
        s.recipeIngredients.push({
          id: nextId(s, "recipeIngredients"),
          recipeId: rid,
          ingredientId: ri.ingredientId,
          quantity: isQty ? ri.quantity : null,
          unitConversionId: isQty ? ri.unitConversionId : null,
          displayText: isQty ? null : ri.displayText || null,
          prepNote: ri.prepNote || null,
          sortOrder: i,
        });
      });
      d.steps.forEach((st, i) => {
        const stepId = nextId(s, "recipeSteps");
        s.recipeSteps.push({ id: stepId, recipeId: rid, stepNo: i + 1, content: st.content, imageUrl: st.imageUrl ?? null });
        st.timers.forEach((t, j) => s.stepTimers.push({ id: nextId(s, "stepTimers"), stepId, ...t, sortOrder: j }));
      });
      M.setRecipeTags(s, rid, d.tags ?? []);
      return { id: rid };
    }).then(async (r) => {
      afterImagesChanged();
      return r;
    });
  });
}

/** 圖片可能被換掉或刪除：在背景清掉沒用到的舊圖片 */
function afterImagesChanged() {
  const st = getState();
  if (st) void cleanupImages(st).catch(() => {});
}

function removeRecipeChildren(s: State, recipeId: number) {
  const stepIds = new Set(s.recipeSteps.filter((st) => st.recipeId === recipeId).map((st) => st.id));
  s.stepTimers = s.stepTimers.filter((t) => !stepIds.has(t.stepId));
  s.recipeSteps = s.recipeSteps.filter((st) => st.recipeId !== recipeId);
  s.recipeIngredients = s.recipeIngredients.filter((ri) => ri.recipeId !== recipeId);
}

export async function deleteRecipeAction(recipeId: number) {
  return runAction(() =>
    mutate((s) => {
      if (!s.recipes.some((r) => r.id === recipeId)) throw new AppError("NOT_FOUND", "找不到這道食譜");
      removeRecipeChildren(s, recipeId);
      s.recipeTags = s.recipeTags.filter((t) => t.recipeId !== recipeId);
      s.recipes = s.recipes.filter((r) => r.id !== recipeId);
      // 與伺服器版相同：來源食譜被刪除時，紀錄保留但不再連結
      for (const t of s.transactions) if (t.sourceRecipeId === recipeId) t.sourceRecipeId = null;
      for (const x of s.shoppingItems) if (x.sourceRecipeId === recipeId) x.sourceRecipeId = null;
      return { id: recipeId };
    }).then((r) => {
      afterImagesChanged();
      return r;
    }),
  );
}

// ───────────── 第二階段：庫存管理 ─────────────

export async function adjustStockAction(input: unknown) {
  return runAction(async () => {
    const d = parse(
      z.object({
        operationGroup: uuid,
        ingredientId: z.number().int(),
        targetQuantity: z.number().finite().min(0),
        unitConversionId: z.number().int().nullable().optional(),
        note: z.string().trim().min(1, "請填寫調整原因").max(200),
        expiryDate: dateStr.nullable().optional(),
      }),
      input,
    );
    return mutate((s) => {
      const ratio = d.unitConversionId ? (s.unitConversions.find((c) => c.id === d.unitConversionId && c.ingredientId === d.ingredientId)?.ratioToBase ?? 1) : 1;
      return adjustStock(s, { ...d, targetQuantity: round3(d.targetQuantity * ratio) });
    });
  });
}

export async function deleteIngredientAction(input: unknown) {
  return runAction(async () => {
    const d = parse(z.object({ operationGroup: uuid, ingredientId: z.number().int() }), input);
    return mutate((s) => deleteIngredient(s, d));
  });
}

export async function updateBatchExpiryAction(input: unknown) {
  return runAction(async () => {
    const d = parse(z.object({ operationGroup: uuid, batchId: z.number().int(), expiryDate: dateStr.nullable() }), input);
    return mutate((s) => updateBatchExpiry(s, d));
  });
}

// ───────────── 第二階段：分類、標籤、設定 ─────────────

type Kind = "recipe" | "ingredient";
const nameSchema = z.string().max(100);

export const addCategoryAction = (kind: Kind, name: string) =>
  runAction(() => mutate((s) => (kind === "recipe" ? M.addRecipeCategory(s, parse(nameSchema, name)) : M.addIngredientCategory(s, parse(nameSchema, name)))));

export const renameCategoryAction = (kind: Kind, id: number, name: string) =>
  runAction(() =>
    mutate((s) => (kind === "recipe" ? M.renameRecipeCategory(s, id, parse(nameSchema, name)) : M.renameIngredientCategory(s, id, parse(nameSchema, name)))),
  );

export const deleteCategoryAction = (kind: Kind, id: number) =>
  runAction(() =>
    mutate((s) => (kind === "recipe" ? { ...M.deleteRecipeCategory(s, id), fallbackName: "未分類" } : M.deleteIngredientCategory(s, id))),
  );

export const moveCategoryAction = (kind: Kind, id: number, dir: -1 | 1) =>
  runAction(() => mutate((s) => (kind === "recipe" ? M.moveRecipeCategory(s, id, dir) : M.moveIngredientCategory(s, id, dir)) ?? { id }));

export const renameTagAction = (id: number, name: string) => runAction(() => mutate((s) => M.renameTag(s, id, parse(nameSchema, name))));

export const deleteTagAction = (id: number) => runAction(() => mutate((s) => M.deleteTag(s, id)));

export const updateSettingsAction = (expiryWarningDays: number) =>
  runAction(() => mutate((s) => M.updateSettings(s, { expiryWarningDays })));
