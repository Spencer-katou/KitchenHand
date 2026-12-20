"use client";

import { useRouter } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import { addShoppingItemAction } from "@/local/actions";
import { formatQty } from "@/lib/num";
import type { AddShoppingResult, ShoppingConflict } from "@/local/engine";
import { useToast } from "./Toast";
import { Modal } from "./ui";

export type AddShoppingPayload = {
  ingredientId?: number | null;
  itemName?: string | null;
  quantity?: number | null;
  unitConversionId?: number | null;
  unitText?: string | null;
  sourceType: "manual" | "recipe" | "low_stock";
  sourceRecipeId?: number | null;
};

type Pending = { payload: AddShoppingPayload; conflict: ShoppingConflict; resolve: (ok: boolean) => void };

const q = (n: number | null, u: string | null) => (n === null ? "（未填數量）" : `${formatQty(n)} ${u ?? ""}`.trim());

/**
 * 加入購物清單。若同食材已在待購買，跳出視窗詢問：合併數量／更新數量／取消。
 * 可以一次加入多項（例如「全部缺料加入購物清單」），衝突會逐一詢問。
 */
export function useAddToShopping() {
  const toast = useToast();
  const router = useRouter();
  const [pending, setPending] = useState<Pending | null>(null);
  const busy = useRef(false);

  const send = useCallback(
    async (payload: AddShoppingPayload, mode: "ask" | "merge" | "replace") => {
      const r = await addShoppingItemAction({ ...payload, mode });
      if (!r.ok) {
        toast(r.error, "error");
        return null;
      }
      return r.data as AddShoppingResult;
    },
    [toast],
  );

  const addOne = useCallback(
    async (payload: AddShoppingPayload, opts: { silent?: boolean } = {}): Promise<boolean> => {
      const res = await send(payload, "ask");
      if (!res) return false;
      if (res.status === "conflict") {
        return new Promise<boolean>((resolve) => setPending({ payload, conflict: res.conflict, resolve }));
      }
      if (!opts.silent) toast(`已加入購物清單`);
      return true;
    },
    [send, toast],
  );

  const add = useCallback(
    async (payloads: AddShoppingPayload | AddShoppingPayload[]) => {
      if (busy.current) return;
      busy.current = true;
      try {
        const list = Array.isArray(payloads) ? payloads : [payloads];
        let n = 0;
        for (const p of list) if (await addOne(p, { silent: list.length > 1 })) n++;
        if (list.length > 1 && n) toast(`已處理 ${n} 項購物清單`);
      } finally {
        busy.current = false;
      }
    },
    [addOne, router, toast],
  );

  const choose = async (mode: "merge" | "replace" | null) => {
    if (!pending) return;
    const p = pending;
    setPending(null);
    if (!mode) return p.resolve(false);
    const r = await send(p.payload, mode);
    if (r && r.status !== "conflict" && r.status !== "added") {
      toast(`已將${r.itemName}${mode === "merge" ? "合併" : "更新"}為 ${q(r.quantity, r.unit)}`);
    }
    p.resolve(!!r);
  };

  const dialog = pending ? (
    <Modal
      open
      onClose={() => choose(null)}
      title="購物清單已有這個項目"
      footer={<button className="btn-secondary flex-1" onClick={() => choose(null)}>取消</button>}
    >
      <p className="mb-4">
        購物清單已有 <b>{pending.conflict.itemName} {q(pending.conflict.existingQuantity, pending.conflict.existingUnit)}</b>，
        這次要加入 <b>{q(pending.conflict.incomingQuantity, pending.conflict.incomingUnit)}</b>。
      </p>
      <div className="flex flex-col gap-2">
        <button className="btn-primary w-full" onClick={() => choose("merge")}>
          合併為 {q(pending.conflict.mergedQuantity, pending.conflict.mergedUnit)}
        </button>
        <button className="btn-secondary w-full" onClick={() => choose("replace")}>
          更新為 {q(pending.conflict.incomingQuantity, pending.conflict.incomingUnit)}
        </button>
      </div>
    </Modal>
  ) : null;

  return { add, dialog };
}
