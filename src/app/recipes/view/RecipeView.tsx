"use client";

import { useState } from "react";
import { StoredImage } from "@/components/ImageField";
import { useTimers } from "@/components/timers/TimerProvider";
import { ColumnTitle, Tabs } from "@/components/ui";
import { UsageDialog } from "@/components/UsageDialog";
import { useAddToShopping, type AddShoppingPayload } from "@/components/useAddToShopping";
import { formatQty, round3 } from "@/lib/num";
import type { getRecipeDetail, IngredientOption, RecipeIngredientView } from "@/local/queries";
import { formatClock, formatDuration, remainingOf } from "@/lib/timers";

type Data = NonNullable<Awaited<ReturnType<typeof getRecipeDetail>>>;

type Status =
  | { kind: "enough"; need: number; stock: number }
  | { kind: "short"; need: number; stock: number; short: number }
  | { kind: "has" }
  | { kind: "missing" };

/** 食譜與庫存比對（流程 3）。數量以食譜使用的單位顯示。 */
function statusOf(ri: RecipeIngredientView, factor: number): Status {
  if (ri.trackingMode === "presence") return ri.hasAvailable ? { kind: "has" } : { kind: "missing" };
  const need = round3((ri.quantity ?? 0) * factor);
  const stock = round3(ri.available / ri.ratio);
  const short = round3(Math.max(0, need - stock));
  return short > 0 ? { kind: "short", need, stock, short } : { kind: "enough", need, stock };
}

export function RecipeView({ data, options }: { data: Data; options: IngredientOption[] }) {
  const { recipe } = data;
  const [tab, setTab] = useState<"prep" | "steps">("prep");
  const [servings, setServings] = useState(recipe.servings);
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const [usageOpen, setUsageOpen] = useState(false);
  const { add, dialog } = useAddToShopping();
  const factor = servings / recipe.servings;

  const rows = data.ingredients.map((ri) => ({ ri, status: statusOf(ri, factor) }));
  const missing = rows.filter((r) => r.status.kind === "short" || r.status.kind === "missing");

  const payloadFor = (ri: RecipeIngredientView, s: Status): AddShoppingPayload => ({
    ingredientId: ri.ingredientId,
    quantity: s.kind === "short" ? Math.round(s.short * 100) / 100 : null,
    unitConversionId: ri.unitConversionId,
    sourceType: "recipe",
    sourceRecipeId: recipe.id,
  });

  const step = recipe.servings >= 1 ? 1 : 0.5;

  return (
    <div>
      <div className="card mb-4 lg:mb-6 lg:flex lg:gap-6">
        {recipe.imageUrl && (
          <StoredImage refId={recipe.imageUrl} alt={recipe.name} className="mb-3 aspect-[4/3] w-full rounded-xl object-cover lg:mb-0 lg:w-72 lg:shrink-0" />
        )}
        <div className="min-w-0 flex-1">
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm text-stone-500">
          <span className="chip bg-stone-100 text-stone-700">{data.categoryName ?? "未分類"}</span>
          {data.tags.map((t) => (
            <span key={t} className="chip bg-brand-50 text-brand-700">#{t}</span>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="whitespace-nowrap text-sm font-medium">份量</span>
          <button className="btn-secondary h-11 w-11 p-0 text-xl" aria-label="減少份量" onClick={() => setServings((s) => Math.max(step, round3(s - step)))}>−</button>
          <span className="min-w-[3rem] text-center text-xl font-bold tabular-nums">{formatQty(servings)}</span>
          <button className="btn-secondary h-11 w-11 p-0 text-xl" aria-label="增加份量" onClick={() => setServings((s) => round3(s + step))}>＋</button>
          <span className="whitespace-nowrap text-sm text-stone-500">人份</span>
          {servings !== recipe.servings && (
            <button className="btn-ghost btn-sm whitespace-nowrap text-brand-700" onClick={() => setServings(recipe.servings)}>
              恢復 {formatQty(recipe.servings)} 人份
            </button>
          )}
        </div>
        {recipe.note && (
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer font-medium text-stone-600">備註</summary>
            <p className="mt-2 whitespace-pre-wrap text-stone-600">{recipe.note}</p>
          </details>
        )}
        </div>
      </div>

      <Tabs
        className="lg:hidden"
        value={tab}
        onChange={setTab}
        items={[
          { value: "prep", label: <>食材準備{missing.length > 0 && <span className="ml-1 text-red-600">（缺 {missing.length}）</span>}</> },
          { value: "steps", label: "料理步驟" },
        ]}
      />

      <div className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-6">
      <div className={tab === "prep" ? "" : "hidden lg:block"}>
          <ColumnTitle>食材準備{missing.length > 0 && <span className="ml-2 text-base text-red-600">缺 {missing.length} 項</span>}</ColumnTitle>
          {missing.length > 1 && (
            <button className="btn-secondary mb-3 w-full" onClick={() => add(missing.map((m) => payloadFor(m.ri, m.status)))}>
              🛒 全部缺料加入購物清單（{missing.length}）
            </button>
          )}
          <ul className="card divide-y divide-stone-100 p-0">
            {rows.map(({ ri, status }) => {
              const done = checked.has(ri.id);
              return (
                <li key={ri.id} className="flex items-center gap-3 px-4 py-3">
                  <input
                    type="checkbox"
                    aria-label={`已準備${ri.name}`}
                    className="h-6 w-6 shrink-0 accent-brand-600"
                    checked={done}
                    onChange={() => setChecked((s) => { const n = new Set(s); if (n.has(ri.id)) n.delete(ri.id); else n.add(ri.id); return n; })}
                  />
                  <div className={`min-w-0 flex-1 ${done ? "text-stone-400 line-through" : ""}`}>
                    <div className="font-medium">
                      {ri.name}
                      <span className="ml-2 font-semibold text-brand-700">
                        {ri.trackingMode === "quantity" ? `${formatQty(round3((ri.quantity ?? 0) * factor))} ${ri.unitName ?? ""}` : ri.displayText}
                      </span>
                    </div>
                    {ri.prepNote && <div className="text-xs text-stone-500">{ri.prepNote}</div>}
                    <StatusLine ri={ri} status={status} />
                  </div>
                  {(status.kind === "short" || status.kind === "missing") &&
                    (ri.inShoppingList ? (
                      <button className="chip bg-blue-50 text-blue-700" onClick={() => add(payloadFor(ri, status))}>🛒 已在清單</button>
                    ) : (
                      <button className="btn-secondary btn-sm shrink-0" onClick={() => add(payloadFor(ri, status))}>加入購物清單</button>
                    ))}
                </li>
              );
            })}
            {rows.length === 0 && <li className="px-4 py-6 text-center text-sm text-stone-500">這道食譜還沒有食材</li>}
          </ul>
          <p className="mt-2 text-xs text-stone-500">勾選只代表準備進度，不會扣庫存。</p>
          {rows.length > 0 && (
            <button className="btn-primary mt-4 w-full" onClick={() => setUsageOpen(true)}>
              🍽 記錄這次料理用量
            </button>
          )}
      </div>

      <div className={tab === "steps" ? "" : "hidden lg:block"}>
        <ColumnTitle>料理步驟</ColumnTitle>
        <Steps data={data} />
      </div>
      </div>

      {usageOpen && (
        <UsageDialog
          title={`記錄用量：${recipe.name}（${formatQty(servings)} 人份）`}
          options={options}
          sourceRecipeId={recipe.id}
          initialRows={data.ingredients
            .filter((ri) => ri.trackingMode === "quantity")
            .map((ri) => ({
              ingredientId: ri.ingredientId,
              quantity: round3((ri.quantity ?? 0) * factor),
              unitConversionId: ri.unitConversionId,
              include: ri.available > 0,
            }))}
          markOutRows={data.ingredients
            .filter((ri) => ri.trackingMode === "presence")
            .map((ri) => ({ ingredientId: ri.ingredientId, name: ri.name, checked: false, displayText: ri.displayText }))}
          onClose={() => setUsageOpen(false)}
        />
      )}
      {dialog}
    </div>
  );
}

function StatusLine({ ri, status }: { ri: RecipeIngredientView; status: Status }) {
  const u = ri.unitName ?? "";
  const expired = ri.expiredQuantity > 0 ? `（另有 ${formatQty(ri.expiredQuantity / ri.ratio)} ${u} 已過期）` : "";
  switch (status.kind) {
    case "enough":
      return <div className="text-xs text-green-700">✅ 足夠（庫存 {formatQty(status.stock)} {u}）</div>;
    case "short":
      return (
        <div className="text-xs text-orange-700">
          ⚠️ 不足：庫存 {formatQty(status.stock)} {u}，缺 {formatQty(status.short)} {u}
          <span className="text-stone-400">{expired}</span>
        </div>
      );
    case "has":
      return <div className="text-xs text-green-700">✅ 有</div>;
    case "missing":
      return <div className="text-xs text-red-600">❌ 缺</div>;
  }
}

function Steps({ data }: { data: Data }) {
  const timers = useTimers();
  if (data.steps.length === 0) return <p className="card text-center text-sm text-stone-500">這道食譜還沒有步驟</p>;
  return (
    <ol className="space-y-3">
      {data.steps.map((s) => (
        <li key={s.id} className="card">
          <div className="flex gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-600 font-bold text-white">{s.stepNo}</span>
            <p className="flex-1 whitespace-pre-wrap pt-1 leading-relaxed">{s.content}</p>
          </div>
          {s.imageUrl && (
            <div className="mt-3 pl-11">
              <StoredImage refId={s.imageUrl} alt={`步驟 ${s.stepNo}`} className="max-h-64 w-full rounded-xl object-cover" />
            </div>
          )}
          {s.timers.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2 pl-11">
              {s.timers.map((t) => {
                const key = `step-timer-${t.id}`;
                const active = timers.timers.find((x) => x.sourceKey === key && x.state !== "done");
                return (
                  <button
                    key={t.id}
                    className={`btn btn-sm border-2 ${active ? "border-orange-400 bg-orange-50 text-orange-800" : "border-orange-200 bg-white text-orange-700 hover:bg-orange-50"}`}
                    onClick={() =>
                      timers.add({ sourceKey: key, label: t.label, temperature: t.temperature, recipeName: data.recipe.name, durationSeconds: t.durationSeconds })
                    }
                  >
                    {active ? "⏱" : "▶"} {t.label}
                    {t.temperature !== null && <span className="font-normal">{t.temperature}°C</span>}
                    <span className="font-mono">
                      {active ? (active.state === "ringing" ? "時間到" : formatClock(remainingOf(active, timers.now))) : formatDuration(t.durationSeconds)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}
