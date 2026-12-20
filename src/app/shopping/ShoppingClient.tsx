"use client";

import { uuid } from "@/lib/uuid";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  completePurchaseAction,
  deleteShoppingItemAction,
  toggleShoppingItemAction,
  uncheckShoppingItemsAction,
  updateShoppingQuantityAction,
} from "@/local/actions";
import { IngredientPicker } from "@/components/IngredientPicker";
import { TrackingModeField, type CategoryOption } from "@/components/QuickIngredientDialog";
import { useToast } from "@/components/Toast";
import { ColumnTitle, Empty, ErrorText, Modal, NumberInput, Tabs } from "@/components/ui";
import { useAddToShopping } from "@/components/useAddToShopping";
import { formatDate } from "@/lib/dates";
import { formatQty } from "@/lib/num";
import type { IngredientOption, ShoppingRow } from "@/local/queries";
import { ingredientHref } from "@/local/routes";

const SOURCE_LABEL = { manual: null, recipe: "食譜", low_stock: "低庫存" } as const;

export function ShoppingClient({
  items,
  options,
  categories,
  today,
  autoOpenAdd,
}: {
  items: ShoppingRow[];
  options: IngredientOption[];
  categories: CategoryOption[];
  today: string;
  autoOpenAdd?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [tab, setTab] = useState<"todo" | "done">("todo");
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(!!autoOpenAdd);
  const [editing, setEditing] = useState<ShoppingRow | null>(null);
  const [purchasing, setPurchasing] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const match = (r: ShoppingRow) => !q.trim() || r.itemName.includes(q.trim());
  const pending = items.filter((r) => r.status === "pending" && match(r));
  const checked = items.filter((r) => r.status === "checked" && match(r));
  const allChecked = items.filter((r) => r.status === "checked");
  const purchased = items.filter((r) => r.status === "purchased" && match(r));
  const purchasedGroups = useMemo(() => {
    const m = new Map<string, ShoppingRow[]>();
    for (const r of purchased) {
      const key = r.purchaseDate ?? "—";
      m.set(key, [...(m.get(key) ?? []), r]);
    }
    return [...m.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));
  }, [purchased]);

  const toggle = async (r: ShoppingRow) => {
    setBusyId(r.id);
    const res = await toggleShoppingItemAction(r.id, r.status === "pending");
    setBusyId(null);
    if (!res.ok) toast(res.error, "error");
  };

  const remove = async (r: ShoppingRow) => {
    if (!confirm(`刪除「${r.itemName}」？`)) return;
    const res = await deleteShoppingItemAction(r.id);
    if (!res.ok) toast(res.error, "error");
  };

  const qtyText = (r: ShoppingRow, quantity: number | null, unitId: number | null) => {
    if (quantity === null) return "";
    const opt = options.find((o) => o.id === r.ingredientId);
    const unit = opt?.units.find((u) => u.id === unitId)?.name ?? (r.ingredientId ? opt?.baseUnit : r.unitText) ?? r.unitLabel ?? "";
    return `${formatQty(quantity)} ${unit}`.trim();
  };

  const row = (r: ShoppingRow) => {
    const done = r.status === "checked";
    const source = SOURCE_LABEL[r.sourceType];
    return (
      <li key={r.id} className={`flex items-center gap-2 px-3 py-2 ${busyId === r.id ? "opacity-50" : ""}`}>
        <button
          className="flex min-h-[44px] flex-1 items-center gap-3 text-left"
          onClick={() => toggle(r)}
          aria-pressed={done}
          aria-label={`${done ? "取消劃掉" : "劃掉"}${r.itemName}`}
        >
          <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 ${done ? "border-brand-600 bg-brand-600 text-white" : "border-stone-300"}`}>
            {done && "✓"}
          </span>
          <span className={`flex-1 ${done ? "text-stone-400 line-through" : ""}`}>
            <span className="font-medium">{r.itemName}</span>
            <span className="ml-2 text-sm text-stone-500">{qtyText(r, r.plannedQuantity, r.plannedUnitConversionId)}</span>
            {source && (
              <span className="chip ml-2 bg-stone-100 text-stone-500 no-underline">
                {r.sourceType === "recipe" && r.recipeName ? `📖 ${r.recipeName}` : source}
              </span>
            )}
          </span>
        </button>
        <button className="btn-ghost btn-sm" aria-label={`修改${r.itemName}數量`} onClick={() => setEditing(r)}>✎</button>
        <button className="btn-ghost btn-sm text-red-600" aria-label={`刪除${r.itemName}`} onClick={() => remove(r)}>✕</button>
      </li>
    );
  };

  return (
    <div>
      <Tabs
        className="lg:hidden"
        value={tab}
        onChange={setTab}
        items={[
          { value: "todo", label: `待購買（${items.filter((r) => r.status !== "purchased").length}）` },
          { value: "done", label: "已購買" },
        ]}
      />
      <div className="mb-3 flex gap-2 lg:mb-6 lg:max-w-2xl">
        <input className="input flex-1" placeholder="搜尋項目" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className={`btn-primary ${tab === "todo" ? "" : "hidden lg:inline-flex"}`} onClick={() => setAdding(true)}>＋ 新增</button>
      </div>

      <div className="lg:grid lg:grid-cols-5 lg:items-start lg:gap-6">
      <div className={`lg:col-span-3 ${tab === "todo" ? "" : "hidden lg:block"}`}>
          <ColumnTitle>待購買</ColumnTitle>
        <>
          {pending.length + checked.length === 0 ? (
            <Empty>購物清單是空的</Empty>
          ) : (
            <>
              {allChecked.length > 0 && <p className="mb-2 text-sm text-stone-500">已劃掉 {allChecked.length} 項，採買完成後按下方「完成採買」入庫。</p>}
              <ul className="card divide-y divide-stone-100 p-0">
                {pending.map(row)}
                {checked.map(row)}
              </ul>
            </>
          )}
          {allChecked.length > 0 && (
            <div className="fixed inset-x-0 bottom-[calc(57px+var(--timer-h,0px)+env(safe-area-inset-bottom))] z-20 px-4 pb-2 lg:static lg:mt-4 lg:p-0">
              <div className="mx-auto max-w-2xl lg:max-w-none">
                <button className="btn-primary w-full text-base shadow-lg" onClick={() => setPurchasing(true)}>
                  ✅ 完成採買（{allChecked.length}）
                </button>
              </div>
            </div>
          )}
        </>
      </div>

      <div className={`lg:col-span-2 ${tab === "done" ? "" : "hidden lg:block"}`}>
        <ColumnTitle>已購買</ColumnTitle>
        {purchasedGroups.length === 0 ? (
          <Empty>還沒有採買紀錄</Empty>
        ) : (
          <div className="space-y-4">
            {purchasedGroups.map(([date, rows]) => (
              <section key={date}>
                <h2 className="mb-1.5 px-1 text-sm font-semibold text-stone-500">{formatDate(date)} 採買</h2>
                <ul className="card divide-y divide-stone-100 p-0">
                  {rows.map((r) => (
                    <li key={r.id} className="flex items-center justify-between px-4 py-2.5">
                      {r.ingredientId ? (
                        <Link href={ingredientHref(r.ingredientId)} className="font-medium hover:underline">{r.itemName}</Link>
                      ) : (
                        <span className="font-medium">{r.itemName}</span>
                      )}
                      <span className="text-sm text-stone-500">{qtyText(r, r.actualQuantity, r.actualUnitConversionId)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
      </div>

      {adding && <AddItemDialog options={options} onClose={() => setAdding(false)} />}
      {editing && <EditQtyDialog row={editing} unitText={qtyText(editing, 1, editing.plannedUnitConversionId).replace(/^1\s*/, "")} onClose={() => setEditing(null)} />}
      {purchasing && (
        <PurchaseDialog
          rows={allChecked}
          options={options}
          categories={categories}
          today={today}
          onClose={() => setPurchasing(false)}
        />
      )}
    </div>
  );
}

function AddItemDialog({ options, onClose }: { options: IngredientOption[]; onClose: () => void }) {
  const { add, dialog } = useAddToShopping();
  const [ingredientId, setIngredientId] = useState<number | null>(null);
  const [freeName, setFreeName] = useState<string | null>(null);
  const [qty, setQty] = useState<number | null>(null);
  const [unitId, setUnitId] = useState<number | null>(null);
  const [unitText, setUnitText] = useState("");
  const opt = options.find((o) => o.id === ingredientId);
  const [busy, setBusy] = useState(false);
  const ready = !!(ingredientId || freeName);

  const submit = async (again: boolean) => {
    setBusy(true);
    await add({
      ingredientId,
      itemName: freeName,
      quantity: qty,
      unitConversionId: opt ? unitId : null,
      unitText: opt ? null : unitText || null,
      sourceType: "manual",
    });
    setBusy(false);
    if (again) {
      setIngredientId(null);
      setFreeName(null);
      setQty(null);
      setUnitId(null);
      setUnitText("");
    } else onClose();
  };

  return (
    <>
      <Modal
        open
        onClose={onClose}
        title="新增購物項目"
        footer={
          <>
            <button className="btn-secondary flex-1" disabled={!ready || busy} onClick={() => submit(true)}>加入並繼續</button>
            <button className="btn-primary flex-1" disabled={!ready || busy} onClick={() => submit(false)}>加入</button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="label">項目</label>
            <IngredientPicker
              key={`${ingredientId}-${freeName}`}
              options={options}
              value={ingredientId}
              autoFocus
              placeholder="搜尋食材，或直接輸入名稱"
              onSelect={(o) => {
                setIngredientId(o.id);
                setFreeName(null);
                setUnitId(null);
              }}
              onFreeText={(n) => {
                setFreeName(n);
                setIngredientId(null);
              }}
            />
            {freeName && <p className="mt-1 text-xs text-stone-500">「{freeName}」還沒有連結食材，入庫時可以選擇連結或建立新食材。</p>}
          </div>
          {ready && opt?.trackingMode !== "presence" && (
            <div>
              <label className="label">數量（選填）</label>
              <div className="flex gap-2">
                <NumberInput value={qty} onChange={setQty} />
                {opt ? (
                  <select className="input w-28" value={unitId ?? ""} onChange={(e) => setUnitId(e.target.value ? Number(e.target.value) : null)}>
                    {opt.units.map((u) => (
                      <option key={u.id ?? "base"} value={u.id ?? ""}>{u.name}</option>
                    ))}
                  </select>
                ) : (
                  <input className="input w-28" placeholder="單位" value={unitText} onChange={(e) => setUnitText(e.target.value)} />
                )}
              </div>
            </div>
          )}
        </div>
      </Modal>
      {dialog}
    </>
  );
}

function EditQtyDialog({ row, unitText, onClose }: { row: ShoppingRow; unitText: string; onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [qty, setQty] = useState<number | null>(row.plannedQuantity);
  const save = async () => {
    const r = await updateShoppingQuantityAction(row.id, qty);
    if (!r.ok) return toast(r.error, "error");
    onClose();
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={`修改「${row.itemName}」數量`}
      footer={
        <>
          <button className="btn-secondary flex-1" onClick={onClose}>取消</button>
          <button className="btn-primary flex-1" onClick={save}>儲存</button>
        </>
      }
    >
      <div className="flex items-center gap-2">
        <NumberInput value={qty} onChange={setQty} placeholder="不指定數量" />
        <span className="whitespace-nowrap">{unitText}</span>
      </div>
    </Modal>
  );
}

type PurchaseLine = {
  shoppingItemId: number;
  itemName: string;
  link: "existing" | "new";
  ingredientId: number | null;
  newName: string;
  newCategoryId: number;
  newMode: "quantity" | "presence";
  newBaseUnit: string;
  quantity: number | null;
  unitConversionId: number | null;
  expiryDate: string;
};

/** 完成採買：確認實際數量與保存期限後一次入庫 */
function PurchaseDialog({
  rows,
  options: initialOptions,
  categories,
  today,
  onClose,
}: {
  rows: ShoppingRow[];
  options: IngredientOption[];
  categories: CategoryOption[];
  today: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const options = initialOptions;
  const operationGroup = useMemo(() => uuid(), []);
  const fallback = categories.find((c) => c.isFallback) ?? categories[0];
  const [purchaseDate, setPurchaseDate] = useState(today);
  const [lines, setLines] = useState<PurchaseLine[]>(() =>
    rows.map((r) => ({
      shoppingItemId: r.id,
      itemName: r.itemName,
      link: r.ingredientId ? "existing" : "new",
      ingredientId: r.ingredientId,
      newName: r.itemName,
      newCategoryId: fallback?.id ?? 0,
      newMode: "quantity",
      newBaseUnit: r.unitText ?? "",
      quantity: r.plannedQuantity,
      unitConversionId: r.plannedUnitConversionId,
      expiryDate: "",
    })),
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (lines.length === 0) onClose();
  }, [lines.length, onClose]);

  const set = (id: number, patch: Partial<PurchaseLine>) => setLines((ls) => ls.map((l) => (l.shoppingItemId === id ? { ...l, ...patch } : l)));

  const cancelLine = async (id: number) => {
    const r = await uncheckShoppingItemsAction([id]);
    if (!r.ok) return toast(r.error, "error");
    setLines((ls) => ls.filter((l) => l.shoppingItemId !== id));
  };

  const modeOf = (l: PurchaseLine) => (l.link === "existing" ? options.find((o) => o.id === l.ingredientId)?.trackingMode : l.newMode);

  const problems = lines.flatMap((l) => {
    const mode = modeOf(l);
    const p: string[] = [];
    if (l.link === "existing" && !l.ingredientId) p.push(`「${l.itemName}」請選擇要連結的食材`);
    if (l.link === "new" && !l.newName.trim()) p.push(`「${l.itemName}」請輸入新食材名稱`);
    if (l.link === "new" && l.newMode === "quantity" && !l.newBaseUnit.trim()) p.push(`「${l.itemName}」請輸入基本單位`);
    if (mode === "quantity" && !(l.quantity && l.quantity > 0)) p.push(`「${l.itemName}」請輸入實際購買數量`);
    return p;
  });

  const submit = async () => {
    if (problems.length) return setError(problems[0]);
    setBusy(true);
    setError(null);
    const r = await completePurchaseAction({
      operationGroup,
      purchaseDate,
      items: lines.map((l) => {
        const mode = modeOf(l);
        return {
          shoppingItemId: l.shoppingItemId,
          ingredientId: l.link === "existing" ? l.ingredientId : null,
          newIngredient:
            l.link === "new"
              ? { name: l.newName.trim(), categoryId: l.newCategoryId, trackingMode: l.newMode, baseUnit: l.newMode === "quantity" ? l.newBaseUnit.trim() : null }
              : null,
          quantity: mode === "quantity" ? l.quantity : null,
          unitConversionId: l.link === "existing" && mode === "quantity" ? l.unitConversionId : null,
          expiryDate: l.expiryDate || null,
        };
      }),
    });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    toast(`已入庫 ${lines.length} 項`);
    onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="確認入庫"
      footer={
        <>
          <button className="btn-secondary flex-1" onClick={onClose}>返回</button>
          <button className="btn-primary flex-1" disabled={busy || lines.length === 0} onClick={submit}>
            {busy ? "入庫中…" : `確認入庫（${lines.length}）`}
          </button>
        </>
      }
    >
      <div className="mb-4">
        <label className="label">購買日期（所有項目共用）</label>
        <input type="date" className="input" value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} />
      </div>
      <ul className="space-y-3">
        {lines.map((l) => {
          const opt = l.link === "existing" ? options.find((o) => o.id === l.ingredientId) : undefined;
          const mode = modeOf(l);
          const unlinkedOrigin = !rows.find((r) => r.id === l.shoppingItemId)?.ingredientId;
          return (
            <li key={l.shoppingItemId} className="rounded-xl border border-stone-200 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-semibold">{l.itemName}</span>
                <button className="btn-ghost btn-sm" onClick={() => cancelLine(l.shoppingItemId)}>取消此項</button>
              </div>

              {unlinkedOrigin && (
                <div className="mb-3 rounded-lg bg-amber-50 p-2">
                  <p className="mb-2 text-xs text-amber-800">這個項目還沒有連結食材，請選擇：</p>
                  <div className="mb-2 flex gap-2 text-sm">
                    <label className="flex items-center gap-1">
                      <input type="radio" checked={l.link === "existing"} onChange={() => set(l.shoppingItemId, { link: "existing" })} /> 連到現有食材
                    </label>
                    <label className="flex items-center gap-1">
                      <input type="radio" checked={l.link === "new"} onChange={() => set(l.shoppingItemId, { link: "new" })} /> 建立新食材
                    </label>
                  </div>
                  {l.link === "existing" ? (
                    <IngredientPicker options={options} value={l.ingredientId} onSelect={(o) => set(l.shoppingItemId, { ingredientId: o.id, unitConversionId: null })} />
                  ) : (
                    <div className="space-y-2">
                      <input className="input" value={l.newName} onChange={(e) => set(l.shoppingItemId, { newName: e.target.value })} placeholder="食材名稱" />
                      <select className="input" value={l.newCategoryId} onChange={(e) => set(l.shoppingItemId, { newCategoryId: Number(e.target.value) })}>
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                      </select>
                      <TrackingModeField mode={l.newMode} onChange={(m) => set(l.shoppingItemId, { newMode: m })} />
                    </div>
                  )}
                </div>
              )}

              <div className="flex gap-2">
                {mode === "quantity" && (
                  <div className="flex-1">
                    <label className="label">實際數量</label>
                    <div className="flex gap-1">
                      <NumberInput value={l.quantity} onChange={(v) => set(l.shoppingItemId, { quantity: v })} />
                      {opt ? (
                        <select
                          className="input w-20 px-2"
                          value={l.unitConversionId ?? ""}
                          onChange={(e) => set(l.shoppingItemId, { unitConversionId: e.target.value ? Number(e.target.value) : null })}
                        >
                          {opt.units.map((u) => (
                            <option key={u.id ?? "base"} value={u.id ?? ""}>{u.name}</option>
                          ))}
                        </select>
                      ) : l.link === "new" ? (
                        <input className="input w-20 px-2" placeholder="單位" value={l.newBaseUnit} onChange={(e) => set(l.shoppingItemId, { newBaseUnit: e.target.value })} />
                      ) : null}
                    </div>
                  </div>
                )}
                <div className="flex-1">
                  <label className="label">保存期限（選填）</label>
                  <input type="date" className="input" value={l.expiryDate} onChange={(e) => set(l.shoppingItemId, { expiryDate: e.target.value })} />
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="mt-3">
        <ErrorText>{error}</ErrorText>
      </div>
    </Modal>
  );
}
