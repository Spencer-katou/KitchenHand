"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { deleteRecipeAction, saveRecipeAction } from "@/local/actions";
import { ImageField } from "@/components/ImageField";
import { IngredientPicker } from "@/components/IngredientPicker";
import { TagInput } from "@/components/TagInput";
import { QuickIngredientDialog, type CategoryOption } from "@/components/QuickIngredientDialog";
import { useToast } from "@/components/Toast";
import { ErrorText, NumberInput } from "@/components/ui";
import type { IngredientOption } from "@/local/queries";
import { recipeHref } from "@/local/routes";

type IngRow = { key: string; ingredientId: number | null; quantity: number | null; unitConversionId: number | null; displayText: string; prepNote: string };
type TimerRow = { key: string; label: string; temperature: number | null; minutes: number | null; seconds: number | null };
type StepRow = { key: string; content: string; imageUrl: string | null; timers: TimerRow[] };

export type RecipeFormInitial = {
  id: number;
  name: string;
  servings: number;
  categoryId: number | null;
  note: string | null;
  imageUrl: string | null;
  tags: string[];
  ingredients: Omit<IngRow, "key">[];
  steps: { content: string; imageUrl: string | null; timers: { label: string; temperature: number | null; durationSeconds: number }[] }[];
};

let seq = 0;
const k = () => `k${++seq}`;

function move<T>(arr: T[], i: number, d: -1 | 1): T[] {
  const j = i + d;
  if (j < 0 || j >= arr.length) return arr;
  const next = [...arr];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

export function RecipeForm({
  initial,
  ingredientOptions,
  recipeCategories,
  ingredientCategories,
  tagSuggestions = [],
}: {
  initial?: RecipeFormInitial;
  ingredientOptions: IngredientOption[];
  recipeCategories: { id: number; name: string }[];
  ingredientCategories: CategoryOption[];
  tagSuggestions?: string[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [options, setOptions] = useState(ingredientOptions);
  const [name, setName] = useState(initial?.name ?? "");
  const [servings, setServings] = useState<number | null>(initial?.servings ?? 2);
  const [categoryId, setCategoryId] = useState<string>(initial?.categoryId ? String(initial.categoryId) : "");
  const [newCategory, setNewCategory] = useState("");
  const [note, setNote] = useState(initial?.note ?? "");
  const [imageUrl, setImageUrl] = useState<string | null>(initial?.imageUrl ?? null);
  const [tags, setTags] = useState<string[]>(initial?.tags ?? []);
  const [ings, setIngs] = useState<IngRow[]>(
    initial?.ingredients.map((i) => ({ ...i, key: k() })) ?? [{ key: k(), ingredientId: null, quantity: null, unitConversionId: null, displayText: "", prepNote: "" }],
  );
  const [steps, setSteps] = useState<StepRow[]>(
    initial?.steps.map((s) => ({
      key: k(),
      content: s.content,
      imageUrl: s.imageUrl,
      timers: s.timers.map((t) => ({ key: k(), label: t.label, temperature: t.temperature, minutes: Math.floor(t.durationSeconds / 60), seconds: t.durationSeconds % 60 })),
    })) ?? [{ key: k(), content: "", imageUrl: null, timers: [] }],
  );
  const [creating, setCreating] = useState<{ rowKey: string; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const setIng = (key: string, patch: Partial<IngRow>) => setIngs((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const setStep = (key: string, patch: Partial<StepRow>) => setSteps((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const setTimer = (stepKey: string, timerKey: string, patch: Partial<TimerRow>) =>
    setSteps((rs) => rs.map((s) => (s.key === stepKey ? { ...s, timers: s.timers.map((t) => (t.key === timerKey ? { ...t, ...patch } : t)) } : s)));

  const save = async () => {
    setError(null);
    const payload = {
      name,
      servings: servings ?? 0,
      categoryId: categoryId && categoryId !== "__new" ? Number(categoryId) : null,
      newCategoryName: categoryId === "__new" ? newCategory.trim() || null : null,
      note: note.trim() || null,
      imageUrl,
      tags,
      ingredients: ings
        .filter((r) => r.ingredientId)
        .map((r) => ({
          ingredientId: r.ingredientId!,
          quantity: r.quantity,
          unitConversionId: r.unitConversionId,
          displayText: r.displayText.trim() || null,
          prepNote: r.prepNote.trim() || null,
        })),
      steps: steps
        .filter((s) => s.content.trim())
        .map((s) => ({
          content: s.content,
          imageUrl: s.imageUrl,
          timers: s.timers.map((t) => ({ label: t.label, temperature: t.temperature, durationSeconds: (t.minutes ?? 0) * 60 + (t.seconds ?? 0) })),
        })),
    };
    setBusy(true);
    const r = await saveRecipeAction(initial?.id ?? null, payload);
    setBusy(false);
    if (!r.ok) {
      setError(r.error);
      window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
      return;
    }
    toast("食譜已儲存");
    router.push(recipeHref((r.data as { id: number }).id));
  };

  const remove = async () => {
    if (!initial || !confirm(`確定要刪除「${initial.name}」嗎？這個動作無法復原。`)) return;
    const r = await deleteRecipeAction(initial.id);
    if (!r.ok) return toast(r.error, "error");
    toast("食譜已刪除");
    router.push("/recipes");
  };

  return (
    <div className="space-y-5">
      <div className="space-y-5 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6 lg:space-y-0">
      <div className="space-y-5">
      <section className="card space-y-3">
        <h2 className="font-bold">基本資料</h2>
        <div>
          <label className="label">料理名稱 *</label>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="例如：日式咖哩" />
        </div>
        <div className="flex gap-3">
          <div className="flex-1">
            <label className="label">原始份量（人份）*</label>
            <NumberInput value={servings} onChange={setServings} min={0} />
          </div>
          <div className="flex-1">
            <label className="label">分類</label>
            <select className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">未分類</option>
              {recipeCategories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
              <option value="__new">＋ 新增分類…</option>
            </select>
          </div>
        </div>
        {categoryId === "__new" && <input className="input" value={newCategory} onChange={(e) => setNewCategory(e.target.value)} placeholder="新分類名稱" autoFocus />}
        <div>
          <span className="label">標籤</span>
          <TagInput value={tags} onChange={setTags} suggestions={tagSuggestions} />
        </div>
        <div>
          <span className="label">料理圖片</span>
          <ImageField value={imageUrl} onChange={setImageUrl} label="加入料理圖片" />
        </div>
        <div>
          <label className="label">備註</label>
          <textarea className="input min-h-[80px]" value={note} onChange={(e) => setNote(e.target.value)} placeholder="料理心得、食材替代方式…" />
        </div>
      </section>

      <section className="card">
        <h2 className="mb-3 font-bold">食材</h2>
        <ul className="space-y-3">
          {ings.map((r, i) => {
            const opt = options.find((o) => o.id === r.ingredientId);
            return (
              <li key={r.key} className="rounded-xl border border-stone-200 p-3">
                <div className="mb-2 flex items-start gap-1">
                  <div className="flex-1">
                    <IngredientPicker
                      options={options}
                      value={r.ingredientId}
                      onSelect={(o) => setIng(r.key, { ingredientId: o.id, unitConversionId: null })}
                      onCreate={(n) => setCreating({ rowKey: r.key, name: n })}
                    />
                  </div>
                  <button className="btn-ghost btn-sm" aria-label="上移" onClick={() => setIngs((a) => move(a, i, -1))}>↑</button>
                  <button className="btn-ghost btn-sm" aria-label="下移" onClick={() => setIngs((a) => move(a, i, 1))}>↓</button>
                  <button className="btn-ghost btn-sm text-red-600" aria-label="刪除" onClick={() => setIngs((a) => a.filter((x) => x.key !== r.key))}>✕</button>
                </div>
                {opt && (
                  <div className="flex gap-2">
                    {opt.trackingMode === "quantity" ? (
                      <>
                        <NumberInput value={r.quantity} onChange={(v) => setIng(r.key, { quantity: v })} placeholder="數量" className="w-24" ariaLabel="數量" />
                        <select
                          className="input w-24"
                          aria-label="單位"
                          value={r.unitConversionId ?? ""}
                          onChange={(e) => setIng(r.key, { unitConversionId: e.target.value ? Number(e.target.value) : null })}
                        >
                          {opt.units.map((u) => (
                            <option key={u.id ?? "base"} value={u.id ?? ""}>{u.name}</option>
                          ))}
                        </select>
                      </>
                    ) : (
                      <input className="input w-36" value={r.displayText} onChange={(e) => setIng(r.key, { displayText: e.target.value })} placeholder="例如：2 大匙、適量" aria-label="用量說明" />
                    )}
                    <input className="input flex-1" value={r.prepNote} onChange={(e) => setIng(r.key, { prepNote: e.target.value })} placeholder="備註：切丁…" aria-label="準備備註" />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <button className="btn-secondary btn-sm mt-3" onClick={() => setIngs((a) => [...a, { key: k(), ingredientId: null, quantity: null, unitConversionId: null, displayText: "", prepNote: "" }])}>
          ＋ 加入食材
        </button>
      </section>

      </div>
      <section className="card">
        <h2 className="mb-3 font-bold">料理步驟</h2>
        <ol className="space-y-3">
          {steps.map((s, i) => (
            <li key={s.key} className="rounded-xl border border-stone-200 p-3">
              <div className="mb-2 flex items-center gap-1">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-600 text-sm font-bold text-white">{i + 1}</span>
                <span className="flex-1" />
                <button className="btn-ghost btn-sm" aria-label="上移" onClick={() => setSteps((a) => move(a, i, -1))}>↑</button>
                <button className="btn-ghost btn-sm" aria-label="下移" onClick={() => setSteps((a) => move(a, i, 1))}>↓</button>
                <button className="btn-ghost btn-sm text-red-600" aria-label="刪除步驟" onClick={() => setSteps((a) => a.filter((x) => x.key !== s.key))}>✕</button>
              </div>
              <textarea className="input min-h-[72px]" value={s.content} onChange={(e) => setStep(s.key, { content: e.target.value })} placeholder="步驟說明" />
              <div className="mt-2">
                <ImageField compact value={s.imageUrl} onChange={(v) => setStep(s.key, { imageUrl: v })} label="步驟圖片" />
              </div>
              {s.timers.map((t) => (
                <div key={t.key} className="mt-2 rounded-lg bg-orange-50 p-2">
                  <div className="mb-2 flex items-center gap-2">
                    <span aria-hidden>⏱</span>
                    <input className="input flex-1" value={t.label} onChange={(e) => setTimer(s.key, t.key, { label: e.target.value })} placeholder="計時名稱，例如：烤箱烘烤" aria-label="計時名稱" />
                    <button className="btn-ghost btn-sm text-red-600" aria-label="刪除計時器" onClick={() => setStep(s.key, { timers: s.timers.filter((x) => x.key !== t.key) })}>✕</button>
                  </div>
                  <div className="flex items-center gap-1.5 text-sm">
                    <NumberInput value={t.minutes} onChange={(v) => setTimer(s.key, t.key, { minutes: v })} className="w-20" ariaLabel="分鐘" step="1" />
                    分
                    <NumberInput value={t.seconds} onChange={(v) => setTimer(s.key, t.key, { seconds: v })} className="w-20" ariaLabel="秒" step="1" />
                    秒
                    <NumberInput value={t.temperature} onChange={(v) => setTimer(s.key, t.key, { temperature: v })} className="ml-auto w-24" placeholder="溫度" ariaLabel="溫度" />
                    °C
                  </div>
                </div>
              ))}
              <button className="btn-ghost btn-sm mt-2 text-orange-700" onClick={() => setStep(s.key, { timers: [...s.timers, { key: k(), label: "", temperature: null, minutes: 10, seconds: 0 }] })}>
                ＋ 加入計時器
              </button>
            </li>
          ))}
        </ol>
        <button className="btn-secondary btn-sm mt-3" onClick={() => setSteps((a) => [...a, { key: k(), content: "", imageUrl: null, timers: [] }])}>
          ＋ 加入步驟
        </button>
      </section>
      </div>

      <ErrorText>{error}</ErrorText>
      <div className="flex gap-2 lg:sticky lg:bottom-0 lg:-mx-8 lg:justify-end lg:border-t lg:border-stone-200 lg:bg-stone-50/95 lg:px-8 lg:py-3 lg:backdrop-blur">
        {initial && (
          <button className="btn-danger lg:mr-auto" onClick={remove}>刪除</button>
        )}
        <button className="btn-secondary flex-1 lg:w-32 lg:flex-none" onClick={() => router.back()}>取消</button>
        <button className="btn-primary flex-1 lg:w-40 lg:flex-none" disabled={busy} onClick={save}>{busy ? "儲存中…" : "儲存"}</button>
      </div>

      {creating && (
        <QuickIngredientDialog
          initialName={creating.name}
          categories={ingredientCategories}
          onClose={() => setCreating(null)}
          onCreated={(o) => {
            setOptions((os) => [...os, o].sort((a, b) => a.name.localeCompare(b.name)));
            setIng(creating.rowKey, { ingredientId: o.id, unitConversionId: null });
            setCreating(null);
          }}
        />
      )}
    </div>
  );
}
