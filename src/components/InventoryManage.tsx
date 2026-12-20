"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { today } from "@/lib/dates";
import { formatQty } from "@/lib/num";
import { uuid } from "@/lib/uuid";
import { adjustStockAction, deleteIngredientAction } from "@/local/actions";
import { useToast } from "./Toast";
import { ErrorText, Modal, NumberInput } from "./ui";

/** 手動調整（盤點）：輸入實際數量與原因 */
export function AdjustStockButton({ ingredientId, name, unit, available, className = "btn-secondary" }: { ingredientId: number; name: string; unit: string; available: number; className?: string }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [qty, setQty] = useState<number | null>(available);
  const [note, setNote] = useState("");
  const [expiry, setExpiry] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [op, setOp] = useState(() => uuid());
  const diff = qty === null ? 0 : Math.round((qty - available) * 1000) / 1000;

  const submit = async () => {
    setBusy(true);
    setError(null);
    const r = await adjustStockAction({ operationGroup: op, ingredientId, targetQuantity: qty, note, expiryDate: diff > 0 ? expiry || null : null });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    toast(`已將${name}調整為 ${formatQty(qty)} ${unit}`);
    setOpen(false);
    setOp(uuid());
  };

  return (
    <>
      <button
        className={className}
        onClick={() => {
          setQty(available);
          setNote("");
          setExpiry("");
          setError(null);
          setOpen(true);
        }}
      >
        手動調整
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`調整 ${name} 的庫存`}
        footer={
          <>
            <button className="btn-secondary flex-1" onClick={() => setOpen(false)}>取消</button>
            <button className="btn-primary flex-1" disabled={busy || qty === null || diff === 0 || !note.trim()} onClick={submit}>確認調整</button>
          </>
        }
      >
        <p className="mb-3 text-sm text-stone-500">
          目前可用庫存 {formatQty(available)} {unit}。請輸入實際清點的數量（已過期的批次不包含在內，請到保存期限頁處理）。
        </p>
        <div className="space-y-3">
          <div>
            <label className="label">實際數量（{unit}）</label>
            <NumberInput value={qty} onChange={setQty} ariaLabel="實際數量" />
            {diff !== 0 && qty !== null && (
              <p className={`mt-1 text-sm font-semibold ${diff > 0 ? "text-green-700" : "text-red-600"}`}>
                {diff > 0 ? "+" : ""}
                {formatQty(diff)} {unit}
                <span className="ml-1 font-normal text-stone-500">{diff > 0 ? "（會新增一個盤點調整批次）" : "（依先到期先扣）"}</span>
              </p>
            )}
          </div>
          {diff > 0 && (
            <div>
              <label className="label">增加部分的保存期限（選填）</label>
              <input type="date" className="input" value={expiry} min={today()} onChange={(e) => setExpiry(e.target.value)} />
            </div>
          )}
          <div>
            <label className="label">調整原因 *</label>
            <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="例如：盤點、數量記錯、壞掉丟掉" maxLength={200} />
          </div>
          <ErrorText>{error}</ErrorText>
        </div>
      </Modal>
    </>
  );
}

/** 刪除食材（軟刪除，紀錄保留） */
export function DeleteIngredientButton({ ingredientId, name, hasStock, className = "btn-ghost btn-sm text-red-600" }: { ingredientId: number; name: string; hasStock: boolean; className?: string }) {
  const toast = useToast();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [op] = useState(() => uuid());
  const submit = async () => {
    setBusy(true);
    const r = await deleteIngredientAction({ operationGroup: op, ingredientId });
    setBusy(false);
    if (!r.ok) return toast(r.error, "error");
    toast(`已刪除「${name}」`);
    setOpen(false);
    router.push("/inventory");
  };
  return (
    <>
      <button className={className} onClick={() => setOpen(true)}>刪除食材</button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`刪除「${name}」？`}
        footer={
          <>
            <button className="btn-secondary flex-1" onClick={() => setOpen(false)}>取消</button>
            <button className="btn-danger flex-1" disabled={busy} onClick={submit}>刪除</button>
          </>
        }
      >
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-stone-600">
          {hasStock && <li>目前的庫存會全部歸零，並記錄在異動紀錄中。</li>}
          <li>購物清單裡還沒入庫的「{name}」會一併移除。</li>
          <li>用到這項食材的食譜會保留，標示為「已不在食材庫」。</li>
          <li>過去的異動紀錄與採買紀錄會保留。</li>
        </ul>
      </Modal>
    </>
  );
}
