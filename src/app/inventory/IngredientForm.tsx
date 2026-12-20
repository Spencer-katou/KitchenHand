"use client";

import { uuid } from "@/lib/uuid";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { createIngredientAction, updateIngredientAction } from "@/local/actions";
import { TrackingModeField, type CategoryOption } from "@/components/QuickIngredientDialog";
import { useToast } from "@/components/Toast";
import { ingredientHref } from "@/local/routes";
import { ErrorText, NumberInput } from "@/components/ui";

export type IngredientFormInitial = {
  id: number;
  name: string;
  categoryId: number;
  trackingMode: "quantity" | "presence";
  baseUnit: string | null;
  minStock: number | null;
  notifyWhenOut: boolean;
  note: string | null;
  hasBatches: boolean;
};

export function IngredientForm({ initial, categories, today }: { initial?: IngredientFormInitial; categories: CategoryOption[]; today: string }) {
  const router = useRouter();
  const toast = useToast();
  const operationGroup = useMemo(() => uuid(), []);
  const fallback = categories.find((c) => c.isFallback) ?? categories[0];
  const [name, setName] = useState(initial?.name ?? "");
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? fallback?.id ?? 0);
  const [mode, setMode] = useState<"quantity" | "presence">(initial?.trackingMode ?? "quantity");
  const [baseUnit, setBaseUnit] = useState(initial?.baseUnit ?? "");
  const [minStock, setMinStock] = useState<number | null>(initial?.minStock ?? null);
  const [notify, setNotify] = useState(initial?.notifyWhenOut ?? true);
  const [note, setNote] = useState(initial?.note ?? "");
  const [withStock, setWithStock] = useState(false);
  const [qty, setQty] = useState<number | null>(null);
  const [purchaseDate, setPurchaseDate] = useState(today);
  const [expiry, setExpiry] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const locked = !!initial?.hasBatches;

  const submit = async () => {
    setError(null);
    const ingredient = {
      name,
      categoryId,
      trackingMode: mode,
      baseUnit: mode === "quantity" ? baseUnit.trim() || null : null,
      minStock: mode === "quantity" ? minStock : null,
      notifyWhenOut: mode === "presence" ? notify : false,
      note: note.trim() || null,
    };
    if (withStock && mode === "quantity" && !(qty && qty > 0)) return setError("請輸入初始庫存數量");
    setBusy(true);
    const r = initial
      ? await updateIngredientAction(initial.id, ingredient)
      : await createIngredientAction({
          ingredient,
          initialStock: withStock ? { operationGroup, quantity: mode === "quantity" ? qty : null, purchaseDate, expiryDate: expiry || null } : null,
        });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    toast(initial ? "已更新食材" : "已新增食材");
    router.push(ingredientHref((r.data as { id: number }).id));
  };

  return (
    <div className="space-y-4 lg:max-w-2xl">
      <section className="card space-y-3">
        <div>
          <label className="label">名稱 *</label>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="例如：雞蛋" />
        </div>
        <div>
          <label className="label">分類 *</label>
          <select className="input" value={categoryId} onChange={(e) => setCategoryId(Number(e.target.value))}>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>
        <TrackingModeField mode={mode} onChange={setMode} disabled={locked} />
        {mode === "quantity" ? (
          <div className="flex gap-3">
            <div className="flex-1">
              <label className="label">基本單位 *</label>
              <input className="input" value={baseUnit} disabled={locked} onChange={(e) => setBaseUnit(e.target.value)} placeholder="顆、g、ml…" />
            </div>
            <div className="flex-1">
              <label className="label">最低庫存量</label>
              <NumberInput value={minStock} onChange={setMinStock} placeholder="不提醒" />
            </div>
          </div>
        ) : (
          <label className="flex items-center gap-2">
            <input type="checkbox" className="h-5 w-5 accent-brand-600" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
            用完時在首頁提醒
          </label>
        )}
        {locked && <p className="text-xs text-stone-500">已經有庫存紀錄，追蹤方式和基本單位不能修改。</p>}
        <div>
          <label className="label">備註</label>
          <textarea className="input" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
      </section>

      {!initial && (
        <section className="card">
          <label className="flex items-center gap-2 font-semibold">
            <input type="checkbox" className="h-5 w-5 accent-brand-600" checked={withStock} onChange={(e) => setWithStock(e.target.checked)} />
            同時輸入目前庫存
          </label>
          {withStock && (
            <div className="mt-3 space-y-3">
              {mode === "quantity" && (
                <div>
                  <label className="label">數量（{baseUnit || "基本單位"}）*</label>
                  <NumberInput value={qty} onChange={setQty} />
                </div>
              )}
              <div className="flex gap-3">
                <div className="flex-1">
                  <label className="label">購買日期</label>
                  <input type="date" className="input" value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} />
                </div>
                <div className="flex-1">
                  <label className="label">保存期限（選填）</label>
                  <input type="date" className="input" value={expiry} onChange={(e) => setExpiry(e.target.value)} />
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      <ErrorText>{error}</ErrorText>
      <div className="flex gap-2">
        <button className="btn-secondary flex-1" onClick={() => router.back()}>取消</button>
        <button className="btn-primary flex-1" disabled={busy} onClick={submit}>{busy ? "儲存中…" : "儲存"}</button>
      </div>
    </div>
  );
}
