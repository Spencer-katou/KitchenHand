/**
 * 瀏覽器版資料結構：對應伺服器版的 17 張資料表。
 * 整份資料存成一個 JSON 文件，放在瀏覽器的 IndexedDB。
 *
 * 與伺服器版的差異：
 * - 只有一位使用者（資料本來就只在這台裝置），所以不需要 user_id。
 * - 時間以 ISO 字串儲存。
 */
export type TrackingMode = "quantity" | "presence";
export type BatchStatus = "active" | "depleted" | "discarded";
export type TransactionType = "purchase" | "usage" | "adjustment" | "discard" | "mark_out" | "delete";
export type ShoppingStatus = "pending" | "checked" | "purchased";
export type ShoppingSource = "manual" | "recipe" | "low_stock";

export type RecipeCategory = { id: number; name: string; sortOrder: number };
export type Tag = { id: number; name: string };
export type Recipe = {
  id: number;
  categoryId: number | null;
  name: string;
  imageUrl: string | null;
  servings: number;
  note: string | null;
  createdAt: string;
  updatedAt: string;
};
export type RecipeTag = { recipeId: number; tagId: number };
export type RecipeIngredient = {
  id: number;
  recipeId: number;
  ingredientId: number;
  quantity: number | null;
  unitConversionId: number | null;
  displayText: string | null;
  prepNote: string | null;
  sortOrder: number;
};
export type RecipeStep = { id: number; recipeId: number; stepNo: number; content: string; imageUrl: string | null };
export type StepTimer = { id: number; stepId: number; label: string; temperature: number | null; durationSeconds: number; sortOrder: number };

export type IngredientCategory = { id: number; name: string; isFallback: boolean; sortOrder: number };
export type Ingredient = {
  id: number;
  categoryId: number;
  name: string;
  trackingMode: TrackingMode;
  baseUnit: string | null;
  minStock: number | null;
  notifyWhenOut: boolean;
  note: string | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
};
export type UnitConversion = { id: number; ingredientId: number; unitName: string; ratioToBase: number };
export type PurchaseRecord = { id: number; purchaseDate: string; createdAt: string };
export type Batch = {
  id: number;
  ingredientId: number;
  purchaseRecordId: number | null;
  purchaseDate: string;
  purchasedQuantity: number | null;
  remainingQuantity: number | null;
  expiryDate: string | null;
  status: BatchStatus;
  createdAt: string;
};
export type InventoryTransaction = {
  id: number;
  ingredientId: number;
  type: TransactionType;
  quantityChange: number | null;
  totalBefore: number | null;
  totalAfter: number | null;
  sourceRecipeId: number | null;
  purchaseRecordId: number | null;
  operationGroup: string;
  note: string | null;
  createdAt: string;
};
export type TransactionBatch = {
  id: number;
  transactionId: number;
  batchId: number;
  quantityChange: number | null;
  remainingBefore: number | null;
  remainingAfter: number | null;
};
export type ShoppingItem = {
  id: number;
  ingredientId: number | null;
  itemName: string;
  plannedQuantity: number | null;
  plannedUnitConversionId: number | null;
  unitText: string | null;
  status: ShoppingStatus;
  sourceType: ShoppingSource;
  sourceRecipeId: number | null;
  actualQuantity: number | null;
  actualUnitConversionId: number | null;
  purchaseRecordId: number | null;
  note: string | null;
  checkedAt: string | null;
  createdAt: string;
};

export type TableName =
  | "recipeCategories"
  | "tags"
  | "recipes"
  | "recipeIngredients"
  | "recipeSteps"
  | "stepTimers"
  | "ingredientCategories"
  | "ingredients"
  | "unitConversions"
  | "purchaseRecords"
  | "batches"
  | "transactions"
  | "transactionBatches"
  | "shoppingItems";

export type State = {
  /** 資料格式版本，之後升級時用來轉換舊資料 */
  schemaVersion: 1;
  /** 每個資料表的自動編號 */
  seq: Partial<Record<TableName, number>>;
  settings: { expiryWarningDays: number };
  recipeCategories: RecipeCategory[];
  tags: Tag[];
  recipes: Recipe[];
  recipeTags: RecipeTag[];
  recipeIngredients: RecipeIngredient[];
  recipeSteps: RecipeStep[];
  stepTimers: StepTimer[];
  ingredientCategories: IngredientCategory[];
  ingredients: Ingredient[];
  unitConversions: UnitConversion[];
  purchaseRecords: PurchaseRecord[];
  batches: Batch[];
  transactions: InventoryTransaction[];
  transactionBatches: TransactionBatch[];
  shoppingItems: ShoppingItem[];
  savedAt: string | null;
};

export const DEFAULT_INGREDIENT_CATEGORIES = ["蔬菜", "水果", "肉類", "海鮮", "乳製品", "蛋類", "主食", "乾貨", "調味料", "其他"] as const;

export function nextId(s: State, table: TableName): number {
  const n = (s.seq[table] ?? 0) + 1;
  s.seq[table] = n;
  return n;
}

export function initialState(): State {
  const s: State = {
    schemaVersion: 1,
    seq: {},
    settings: { expiryWarningDays: 3 },
    recipeCategories: [],
    tags: [],
    recipes: [],
    recipeTags: [],
    recipeIngredients: [],
    recipeSteps: [],
    stepTimers: [],
    ingredientCategories: [],
    ingredients: [],
    unitConversions: [],
    purchaseRecords: [],
    batches: [],
    transactions: [],
    transactionBatches: [],
    shoppingItems: [],
    savedAt: null,
  };
  DEFAULT_INGREDIENT_CATEGORIES.forEach((name, i) => {
    s.ingredientCategories.push({ id: nextId(s, "ingredientCategories"), name, isFallback: name === "其他", sortOrder: i });
  });
  return s;
}

/** 檢查匯入的備份檔是否為有效資料 */
export function isState(x: unknown): x is State {
  if (!x || typeof x !== "object") return false;
  const s = x as Record<string, unknown>;
  const arrays: (keyof State)[] = [
    "recipeCategories",
    "recipes",
    "recipeIngredients",
    "recipeSteps",
    "stepTimers",
    "ingredientCategories",
    "ingredients",
    "unitConversions",
    "purchaseRecords",
    "batches",
    "transactions",
    "transactionBatches",
    "shoppingItems",
  ];
  return s.schemaVersion === 1 && typeof s.seq === "object" && arrays.every((k) => Array.isArray(s[k]));
}
