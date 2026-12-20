/** 示範資料：方便第一次體驗（資料與備份頁可以載入） */
import { addDays, today } from "@/lib/dates";
import { uuid } from "@/lib/uuid";
import { addStock, createIngredientRecord } from "./engine";
import { nextId, type State } from "./types";

export function loadDemoInto(s: State) {
  if (s.ingredients.length || s.recipes.length) throw new Error("已經有資料，只能在空白狀態載入示範資料");
  const t = today();
  const cat = (name: string) => s.ingredientCategories.find((c) => c.name === name)?.id ?? s.ingredientCategories.find((c) => c.isFallback)!.id;
  const mk = (name: string, category: string, mode: "quantity" | "presence", baseUnit: string | null, minStock: number | null = null) =>
    createIngredientRecord(s, { name, categoryId: cat(category), trackingMode: mode, baseUnit, minStock, notifyWhenOut: mode === "presence" });

  const egg = mk("雞蛋", "蛋類", "quantity", "顆", 6);
  const potato = mk("馬鈴薯", "蔬菜", "quantity", "顆", 2);
  const carrot = mk("紅蘿蔔", "蔬菜", "quantity", "根");
  const onion = mk("洋蔥", "蔬菜", "quantity", "顆");
  const pork = mk("豬肉片", "肉類", "quantity", "g", 200);
  const roux = mk("咖哩塊", "調味料", "quantity", "塊");
  const soy = mk("醬油", "調味料", "presence", null);
  const salt = mk("鹽", "調味料", "presence", null);
  const oil = mk("沙拉油", "調味料", "presence", null);

  const add = (ingredientId: number, quantity: number | null, purchaseOffset: number, expiryOffset: number | null) =>
    addStock(s, { operationGroup: uuid(), ingredientId, purchaseDate: addDays(t, purchaseOffset), quantity, expiryDate: expiryOffset === null ? null : addDays(t, expiryOffset) });
  add(egg.id, 10, -19, -1); // 已過期
  add(egg.id, 4, -10, 9);
  add(potato.id, 1, -5, 10);
  add(carrot.id, 2, -3, 2); // 即將到期
  add(onion.id, 3, -7, null);
  add(pork.id, 300, -1, 0); // 今天到期
  add(roux.id, 4, -30, 180);
  add(salt.id, null, -60, null);
  add(oil.id, null, -20, 300);

  const dinner = nextId(s, "recipeCategories");
  s.recipeCategories.push({ id: dinner, name: "晚餐", sortOrder: 0 });
  const rid = nextId(s, "recipes");
  const ts = new Date().toISOString();
  s.recipes.push({ id: rid, categoryId: dinner, name: "日式咖哩", imageUrl: null, servings: 2, note: "可以用地瓜取代部分馬鈴薯，味道更甜。", createdAt: ts, updatedAt: ts });
  const rows: [number, number | null, string | null, string | null][] = [
    [pork.id, 200, null, "切一口大小"],
    [potato.id, 2, null, "切塊"],
    [carrot.id, 1, null, "滾刀切"],
    [onion.id, 1, null, "切絲"],
    [roux.id, 2, null, null],
    [oil.id, null, "1 大匙", null],
    [soy.id, null, "少許", "提味用"],
  ];
  rows.forEach(([ingredientId, quantity, displayText, prepNote], i) =>
    s.recipeIngredients.push({ id: nextId(s, "recipeIngredients"), recipeId: rid, ingredientId, quantity, unitConversionId: null, displayText, prepNote, sortOrder: i }),
  );
  const steps: [string, [string, number | null, number][]][] = [
    ["熱鍋加油，洋蔥炒到透明軟化。", []],
    ["加入豬肉片炒到變色，再加入馬鈴薯、紅蘿蔔拌炒。", []],
    ["加水淹過食材，煮滾後轉小火燉煮。", [["燉煮", null, 15 * 60]]],
    ["關火放入咖哩塊攪拌融化，再開小火煮到濃稠。", [["小火收汁", null, 5 * 60]]],
    ["（選做）烤箱焗烤：鋪上起司烘烤。", [["烤箱烘烤", 200, 10 * 60]]],
  ];
  steps.forEach(([content, timers], i) => {
    const stepId = nextId(s, "recipeSteps");
    s.recipeSteps.push({ id: stepId, recipeId: rid, stepNo: i + 1, content, imageUrl: null });
    timers.forEach(([label, temperature, durationSeconds], j) => s.stepTimers.push({ id: nextId(s, "stepTimers"), stepId, label, temperature, durationSeconds, sortOrder: j }));
  });
}
