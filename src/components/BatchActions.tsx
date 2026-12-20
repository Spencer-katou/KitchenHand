"use client";

import { uuid } from "@/lib/uuid";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { addStockAction, consumeFromBatchAction, discardBatchAction, updateBatchExpiryAction } from "@/local/actions";
import { formatQty } from "@/lib/num";
import type { IngredientOption } from "@/local/queries";
import { useToast } from "./Toast";
import { useAddToShopping, type AddShoppingPayload } from "./useAddToShopping";
import { ErrorText, Modal, NumberInput } from "./ui";

/** 單一批次的操作：只扣這一批、丟棄（到期管理頁、食材詳細頁） */
export function BatchActions({
  batchId,
  name,
  remaining,
  unit,
  trackingMode,
  allowUse = true,
  expiryDate,
}: {
  batchId: number;
  name: string;
  remaining: number | null;
  unit: string | null;
  trackingMode: "quantity" | "presence";
  /** 目前的保存期限；有傳入才顯示「修改期限」 */
  expiryDate?: string | null;
  /** 是否顯示「只扣這一批」；一般批次請用自動先到期先扣 */
  allowUse?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [useOpen, setUseOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [qty, setQty] = useState<number | null>(remaining);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const opUse = useMemo(() => uuid(), []);
  const opDiscard = useMemo(() => uuid(), []);
  const [expOpen, setExpOpen] = useState(false);
  const [newExpiry, setNewExpiry] = useState(expiryDate ?? "");
  const [opExpiry, setOpExpiry] = useState(() => uuid());

  const doExpiry = async () => {
    setBusy(true);
    setError(null);
    const r = await updateBatchExpiryAction({ operationGroup: opExpiry, batchId, expiryDate: newExpiry || null });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    toast(newExpiry ? `已將保存期限改為 ${newExpiry.replaceAll("-", "/")}` : "已移除保存期限");
    setExpOpen(false);
    setOpExpiry(uuid());
  };

  const doUse = async () => {
    setBusy(true);
    setError(null);
    const r = await consumeFromBatchAction({ operationGroup: opUse, batchId, quantity: qty });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    toast(`已扣除 ${name} ${formatQty(qty)} ${unit ?? ""}`);
    setUseOpen(false);
  };
  const doDiscard = async () => {
    setBusy(true);
    const r = await discardBatchAction({ operationGroup: opDiscard, batchId });
    setBusy(false);
    if (!r.ok) return toast(r.error, "error");
    toast(`已丟棄 ${name} 這一批`);
    setDiscardOpen(false);
  };

  return (
    <div className="flex flex-wrap gap-1.5">
      {expiryDate !== undefined && (
        <button
          className="btn-secondary btn-sm"
          onClick={() => {
            setNewExpiry(expiryDate ?? "");
            setError(null);
            setExpOpen(true);
          }}
        >
          修改期限
        </button>
      )}
      {trackingMode === "quantity" && allowUse && (
        <button className="btn-secondary btn-sm" onClick={() => setUseOpen(true)}>記錄使用</button>
      )}
      <button className="btn-secondary btn-sm text-red-600" onClick={() => setDiscardOpen(true)}>丟棄</button>

      <Modal
        open={useOpen}
        onClose={() => setUseOpen(false)}
        title={`使用這一批 ${name}`}
        footer={
          <>
            <button className="btn-secondary flex-1" onClick={() => setUseOpen(false)}>取消</button>
            <button className="btn-primary flex-1" disabled={busy || !qty} onClick={doUse}>確認扣除</button>
          </>
        }
      >
        <p className="mb-3 text-sm text-stone-500">只會扣除這一個批次（剩 {formatQty(remaining)} {unit}）。</p>
        <label className="label">使用數量（{unit}）</label>
        <NumberInput value={qty} onChange={setQty} />
        <div className="mt-3"><ErrorText>{error}</ErrorText></div>
      </Modal>

      <Modal
        open={expOpen}
        onClose={() => setExpOpen(false)}
        title={`修改 ${name} 的保存期限`}
        footer={
          <>
            <button className="btn-secondary flex-1" onClick={() => setExpOpen(false)}>取消</button>
            <button className="btn-primary flex-1" disabled={busy || (newExpiry || null) === (expiryDate ?? null)} onClick={doExpiry}>儲存</button>
          </>
        }
      >
        <p className="mb-3 text-sm text-stone-500">例如放進冷凍後延長期限。修改會記錄在異動紀錄中。</p>
        <label className="label" htmlFor={`exp-${batchId}`}>新的保存期限</label>
        <div className="flex gap-2">
          <input id={`exp-${batchId}`} type="date" className="input" value={newExpiry} onChange={(e) => setNewExpiry(e.target.value)} />
          {newExpiry && <button className="btn-ghost btn-sm whitespace-nowrap" onClick={() => setNewExpiry("")}>不設期限</button>}
        </div>
        <div className="mt-3"><ErrorText>{error}</ErrorText></div>
      </Modal>

      <Modal
        open={discardOpen}
        onClose={() => setDiscardOpen(false)}
        title="丟棄這一批？"
        footer={
          <>
            <button className="btn-secondary flex-1" onClick={() => setDiscardOpen(false)}>取消</button>
            <button className="btn-danger flex-1" disabled={busy} onClick={doDiscard}>丟棄</button>
          </>
        }
      >
        <p>
          {name}
          {trackingMode === "quantity" && ` ${formatQty(remaining)} ${unit ?? ""}`} 將標記為丟棄，並記錄在異動紀錄中。
        </p>
      </Modal>
    </div>
  );
}

/** 食材詳細頁：新增批次（直接入庫） */
export function AddBatchButton({ option, today }: { option: IngredientOption; today: string }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [qty, setQty] = useState<number | null>(null);
  const [unitId, setUnitId] = useState<number | null>(null);
  const [purchaseDate, setPurchaseDate] = useState(today);
  const [expiry, setExpiry] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [op, setOp] = useState(() => uuid());
  const isQty = option.trackingMode === "quantity";

  const submit = async () => {
    setBusy(true);
    setError(null);
    const r = await addStockAction({
      operationGroup: op,
      ingredientId: option.id,
      quantity: isQty ? qty : null,
      unitConversionId: unitId,
      purchaseDate,
      expiryDate: expiry || null,
    });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    toast("已新增批次");
    setOpen(false);
    setQty(null);
    setExpiry("");
    setOp(uuid());
  };

  return (
    <>
      <button className="btn-secondary" onClick={() => setOpen(true)}>＋ 新增批次</button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`新增 ${option.name} 批次`}
        footer={
          <>
            <button className="btn-secondary flex-1" onClick={() => setOpen(false)}>取消</button>
            <button className="btn-primary flex-1" disabled={busy || (isQty && !qty)} onClick={submit}>入庫</button>
          </>
        }
      >
        <div className="space-y-3">
          {isQty && (
            <div>
              <label className="label">數量</label>
              <div className="flex gap-2">
                <NumberInput value={qty} onChange={setQty} />
                <select className="input w-28" value={unitId ?? ""} onChange={(e) => setUnitId(e.target.value ? Number(e.target.value) : null)}>
                  {option.units.map((u) => (
                    <option key={u.id ?? "base"} value={u.id ?? ""}>{u.name}</option>
                  ))}
                </select>
              </div>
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
          <ErrorText>{error}</ErrorText>
        </div>
      </Modal>
    </>
  );
}

/** 單一食材「加入購物清單」按鈕 */
export function AddToShoppingButton({
  payload,
  inList,
  className = "btn-secondary btn-sm",
  label = "加入購物清單",
}: {
  payload: AddShoppingPayload;
  inList?: boolean;
  className?: string;
  label?: string;
}) {
  const { add, dialog } = useAddToShopping();
  return (
    <>
      {inList ? (
        <button className="chip bg-blue-50 px-2 py-1 text-blue-700" onClick={() => add(payload)}>🛒 已在清單</button>
      ) : (
        <button className={className} onClick={() => add(payload)}>{label}</button>
      )}
      {dialog}
    </>
  );
}
