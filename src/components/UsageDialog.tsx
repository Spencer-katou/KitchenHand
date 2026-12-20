"use client";

import { uuid } from "@/lib/uuid";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { recordUsageAction } from "@/local/actions";
import { formatQty } from "@/lib/num";
import type { IngredientOption } from "@/local/queries";
import { IngredientPicker } from "./IngredientPicker";
import { useToast } from "./Toast";
import { ErrorText, Modal, NumberInput } from "./ui";

export type UsageRow = {
  key: string;
  ingredientId: number | null;
  quantity: number | null;
  unitConversionId: number | null;
  include: boolean;
};
export type MarkOutRow = { ingredientId: number; name: string; checked: boolean; displayText?: string | null };

let seq = 0;
const newKey = () => `r${++seq}`;

/**
 * 記錄使用（共用視窗）
 * - 從食譜開啟：預先填好依目前份量換算的用量，只記有無的食材顯示「已用完？」
 * - 從庫存／首頁開啟：自行選擇食材
 * 送出時帶同一組 operationGroup，連按兩次也只會扣一次。
 */
export function UsageDialog({
  options,
  initialRows,
  markOutRows,
  sourceRecipeId,
  title = "記錄使用",
  onClose,
}: {
  options: IngredientOption[];
  initialRows?: Omit<UsageRow, "key">[];
  markOutRows?: MarkOutRow[];
  sourceRecipeId?: number | null;
  title?: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const operationGroup = useMemo(() => uuid(), []);
  const [rows, setRows] = useState<UsageRow[]>(() =>
    initialRows?.length
      ? initialRows.map((r) => ({ ...r, key: newKey() }))
      : [{ key: newKey(), ingredientId: null, quantity: null, unitConversionId: null, include: true }],
  );
  const [marks, setMarks] = useState<MarkOutRow[]>(markOutRows ?? []);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const qtyOptions = options.filter((o) => o.trackingMode === "quantity");
  const presenceOptions = options.filter((o) => o.trackingMode === "presence");
  const fromRecipe = !!sourceRecipeId;

  const set = (key: string, patch: Partial<UsageRow>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const valid = rows.filter((r) => r.include && r.ingredientId && r.quantity && r.quantity > 0);
  const markIds = marks.filter((m) => m.checked).map((m) => m.ingredientId);
  const incomplete = rows.some((r) => r.include && r.ingredientId && !(r.quantity && r.quantity > 0));

  const submit = async () => {
    setBusy(true);
    setError(null);
    const r = await recordUsageAction({
      operationGroup,
      items: valid.map((v) => ({ ingredientId: v.ingredientId!, quantity: v.quantity!, unitConversionId: v.unitConversionId })),
      markOutIngredientIds: markIds,
      sourceRecipeId: sourceRecipeId ?? null,
    });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    toast(`已扣除 ${valid.length + markIds.length} 項食材`);
    onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      footer={
        <>
          <button className="btn-secondary flex-1" onClick={onClose}>取消</button>
          <button className="btn-primary flex-1" disabled={busy || incomplete || valid.length + markIds.length === 0} onClick={submit}>
            {busy ? "處理中…" : `確認扣除（${valid.length + markIds.length}）`}
          </button>
        </>
      }
    >
      {fromRecipe && <p className="mb-3 text-sm text-stone-500">已依目前份量預先填好，請確認實際用量。取消勾選沒用到的食材。</p>}
      <ul className="space-y-3">
        {rows.map((r) => {
          const opt = options.find((o) => o.id === r.ingredientId);
          return (
            <li key={r.key} className={`rounded-xl border border-stone-200 p-3 ${r.include ? "" : "opacity-50"}`}>
              <div className="mb-2 flex items-center gap-2">
                {fromRecipe ? (
                  <label className="flex flex-1 items-center gap-2 font-semibold">
                    <input type="checkbox" className="h-5 w-5 accent-brand-600" checked={r.include} onChange={(e) => set(r.key, { include: e.target.checked })} />
                    {opt?.name ?? "（未知食材）"}
                  </label>
                ) : (
                  <div className="flex-1">
                    <IngredientPicker
                      options={qtyOptions}
                      value={r.ingredientId}
                      onSelect={(o) => set(r.key, { ingredientId: o.id, unitConversionId: null })}
                      placeholder="選擇食材"
                    />
                  </div>
                )}
                {!fromRecipe && rows.length > 1 && (
                  <button className="btn-ghost btn-sm" aria-label="移除" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}>✕</button>
                )}
              </div>
              {r.include && (
                <div className="flex gap-2">
                  <NumberInput value={r.quantity} onChange={(v) => set(r.key, { quantity: v })} placeholder="使用數量" ariaLabel="使用數量" />
                  <select
                    className="input w-28"
                    aria-label="單位"
                    value={r.unitConversionId ?? ""}
                    onChange={(e) => set(r.key, { unitConversionId: e.target.value ? Number(e.target.value) : null })}
                    disabled={!opt}
                  >
                    {(opt?.units ?? [{ id: null, name: "單位", ratio: 1 }]).map((u) => (
                      <option key={u.id ?? "base"} value={u.id ?? ""}>{u.name}</option>
                    ))}
                  </select>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {!fromRecipe && (
        <button className="btn-secondary btn-sm mt-3" onClick={() => setRows((rs) => [...rs, { key: newKey(), ingredientId: null, quantity: null, unitConversionId: null, include: true }])}>
          ＋ 再加一項
        </button>
      )}

      {(marks.length > 0 || (!fromRecipe && presenceOptions.length > 0)) && (
        <div className="mt-5">
          <h3 className="mb-1 text-sm font-semibold text-stone-600">只記有無的食材</h3>
          <p className="mb-2 text-xs text-stone-500">煮菜時不會扣數量；如果這次用完了，請勾選「已用完」。</p>
          <ul className="space-y-1">
            {marks.map((m) => (
              <li key={m.ingredientId}>
                <label className="flex items-center gap-2 rounded-lg px-1 py-1.5">
                  <input
                    type="checkbox"
                    className="h-5 w-5 accent-red-600"
                    checked={m.checked}
                    onChange={(e) => setMarks((ms) => ms.map((x) => (x.ingredientId === m.ingredientId ? { ...x, checked: e.target.checked } : x)))}
                  />
                  <span className="flex-1">{m.name}{m.displayText ? <span className="ml-1 text-xs text-stone-400">{m.displayText}</span> : null}</span>
                  <span className="text-xs text-stone-500">已用完</span>
                </label>
              </li>
            ))}
          </ul>
          {!fromRecipe && (
            <select
              className="input mt-2"
              value=""
              onChange={(e) => {
                const o = presenceOptions.find((x) => x.id === Number(e.target.value));
                if (o && !marks.some((m) => m.ingredientId === o.id)) setMarks((ms) => [...ms, { ingredientId: o.id, name: o.name, checked: true }]);
              }}
            >
              <option value="">＋ 標記其他食材已用完…</option>
              {presenceOptions.filter((o) => !marks.some((m) => m.ingredientId === o.id)).map((o) => (
                <option key={o.id} value={o.id}>{o.name}</option>
              ))}
            </select>
          )}
        </div>
      )}
      <div className="mt-4">
        <ErrorText>{error}</ErrorText>
      </div>
    </Modal>
  );
}

export function formatNeed(q: number | null, unit: string | null) {
  return q === null ? "" : `${formatQty(q)} ${unit ?? ""}`.trim();
}
