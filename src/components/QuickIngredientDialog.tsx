"use client";

import { useState } from "react";
import { createIngredientAction } from "@/local/actions";
import type { IngredientOption } from "@/local/queries";
import { ErrorText, Modal } from "./ui";

export type CategoryOption = { id: number; name: string; isFallback: boolean };

/** 在其他頁面中快速建立食材（不需離開目前頁面） */
export function QuickIngredientDialog({
  initialName,
  categories,
  onClose,
  onCreated,
}: {
  initialName: string;
  categories: CategoryOption[];
  onClose: () => void;
  onCreated: (o: IngredientOption) => void;
}) {
  const fallback = categories.find((c) => c.isFallback) ?? categories[0];
  const [name, setName] = useState(initialName);
  const [categoryId, setCategoryId] = useState(fallback?.id ?? 0);
  const [mode, setMode] = useState<"quantity" | "presence">("quantity");
  const [baseUnit, setBaseUnit] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    setError(null);
    const r = await createIngredientAction({
      ingredient: { name, categoryId, trackingMode: mode, baseUnit: mode === "quantity" ? baseUnit : null, minStock: null, notifyWhenOut: false, note: null },
    });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    onCreated(r.data as IngredientOption);
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="建立新食材"
      footer={
        <>
          <button className="btn-secondary flex-1" onClick={onClose}>取消</button>
          <button className="btn-primary flex-1" disabled={busy || !name.trim() || (mode === "quantity" && !baseUnit.trim())} onClick={submit}>
            建立
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <div>
          <label className="label">名稱</label>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <label className="label">分類</label>
          <select className="input" value={categoryId} onChange={(e) => setCategoryId(Number(e.target.value))}>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>
        <TrackingModeField mode={mode} onChange={setMode} />
        {mode === "quantity" && (
          <div>
            <label className="label">基本單位</label>
            <input className="input" value={baseUnit} placeholder="例如：顆、g、ml、根" onChange={(e) => setBaseUnit(e.target.value)} />
          </div>
        )}
        <ErrorText>{error}</ErrorText>
      </div>
    </Modal>
  );
}

export function TrackingModeField({
  mode,
  onChange,
  disabled,
}: {
  mode: "quantity" | "presence";
  onChange: (m: "quantity" | "presence") => void;
  disabled?: boolean;
}) {
  const opt = (value: "quantity" | "presence", title: string, desc: string) => (
    <label className={`flex flex-1 cursor-pointer flex-col rounded-xl border-2 p-3 ${mode === value ? "border-brand-500 bg-brand-50" : "border-stone-200"} ${disabled ? "opacity-60" : ""}`}>
      <input type="radio" className="sr-only" checked={mode === value} disabled={disabled} onChange={() => onChange(value)} />
      <span className="font-semibold">{title}</span>
      <span className="text-xs text-stone-500">{desc}</span>
    </label>
  );
  return (
    <div>
      <span className="label">追蹤方式</span>
      <div className="flex gap-2">
        {opt("quantity", "計量", "雞蛋、肉、蔬菜")}
        {opt("presence", "只記有無", "醬油、鹽、油")}
      </div>
    </div>
  );
}
