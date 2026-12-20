"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Empty, PageHeader } from "@/components/ui";
import { formatDate } from "@/lib/dates";
import { formatQty } from "@/lib/num";
import { getTransactionLog, TRANSACTION_TYPE_LABEL } from "@/local/queries";
import { ingredientHref } from "@/local/routes";
import { useStore } from "@/local/useStore";

const PAGE = 50;
const TYPE_TONE: Record<string, string> = {
  purchase: "bg-green-50 text-green-800",
  usage: "bg-blue-50 text-blue-800",
  adjustment: "bg-amber-50 text-amber-800",
  discard: "bg-red-50 text-red-700",
  mark_out: "bg-stone-100 text-stone-700",
  delete: "bg-red-50 text-red-700",
};

const time = (iso: string) => new Date(iso).toLocaleString("zh-TW", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
const signed = (n: number) => `${n > 0 ? "+" : ""}${formatQty(n)}`;

export default function TransactionsPage() {
  const s = useStore()!;
  const initial = Number(useSearchParams().get("ingredient")) || undefined;
  const [ingredientId, setIngredientId] = useState<number | undefined>(initial);
  const [type, setType] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState<Set<number>>(new Set());

  const { groups, total } = getTransactionLog(s, { ingredientId, type: type || undefined, from: from || undefined, to: to || undefined });
  const shown = groups.slice(0, limit);
  // 篩選選單：包含已刪除但有紀錄的食材
  const withLog = new Set(s.transactions.map((t) => t.ingredientId));
  const ingredientOptions = s.ingredients
    .filter((i) => withLog.has(i.id))
    .sort((a, b) => a.name.localeCompare(b.name, "zh-Hant"))
    .map((i) => ({ id: i.id, name: i.name + (i.deletedAt ? "（已刪除）" : "") }));
  const filtering = !!(ingredientId || type || from || to);
  const toggle = (id: number) =>
    setOpen((o) => {
      const n = new Set(o);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <>
      <PageHeader title="庫存異動紀錄" back="/inventory" />
      <div className="mb-4 grid grid-cols-2 gap-2 lg:grid-cols-5">
        <select className="input col-span-2 lg:col-span-1" aria-label="食材" value={ingredientId ?? ""} onChange={(e) => (setIngredientId(e.target.value ? Number(e.target.value) : undefined), setLimit(PAGE))}>
          <option value="">全部食材</option>
          {ingredientOptions.map((o) => (
            <option key={o.id} value={o.id}>{o.name}</option>
          ))}
        </select>
        <select className="input col-span-2 lg:col-span-1" aria-label="異動類型" value={type} onChange={(e) => (setType(e.target.value), setLimit(PAGE))}>
          <option value="">全部類型</option>
          {Object.entries(TRANSACTION_TYPE_LABEL).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
        <label className="flex items-center gap-1.5 text-sm text-stone-500">
          從<input type="date" className="input" aria-label="開始日期" value={from} max={to || undefined} onChange={(e) => (setFrom(e.target.value), setLimit(PAGE))} />
        </label>
        <label className="flex items-center gap-1.5 text-sm text-stone-500">
          到<input type="date" className="input" aria-label="結束日期" value={to} min={from || undefined} onChange={(e) => (setTo(e.target.value), setLimit(PAGE))} />
        </label>
        <div className="col-span-2 flex items-center justify-between gap-2 lg:col-span-1">
          <span className="text-sm text-stone-500">共 {total} 筆</span>
          {filtering && (
            <button className="btn-ghost btn-sm" onClick={() => (setIngredientId(undefined), setType(""), setFrom(""), setTo(""))}>清除篩選</button>
          )}
        </div>
      </div>

      {shown.length === 0 ? (
        <Empty>{filtering ? "沒有符合條件的紀錄" : "還沒有任何庫存異動"}</Empty>
      ) : (
        <ul className="space-y-3">
          {shown.map((g) => (
            <li key={g.key} className="card p-0">
              <div className="flex items-baseline justify-between gap-2 border-b border-stone-100 px-4 py-2.5">
                <span className="font-semibold">
                  {g.label}
                  {g.items.length > 1 && <span className="ml-1.5 text-sm font-normal text-stone-500">（{g.items.length} 項）</span>}
                </span>
                <span className="shrink-0 text-xs text-stone-500">{time(g.createdAt)}</span>
              </div>
              <ul className="divide-y divide-stone-100">
                {g.items.map((t) => {
                  const deleted = t.ingredientName.endsWith("（已刪除）");
                  return (
                    <li key={t.id} className="px-4 py-2.5 text-sm">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className={`chip ${TYPE_TONE[t.type] ?? "bg-stone-100"}`}>{TRANSACTION_TYPE_LABEL[t.type]}</span>
                        {deleted ? (
                          <span className="font-medium text-stone-500">{t.ingredientName}</span>
                        ) : (
                          <Link href={ingredientHref(t.ingredientId)} className="font-medium hover:underline">{t.ingredientName}</Link>
                        )}
                        {t.quantityChange !== null && t.quantityChange !== 0 && (
                          <span className={`font-semibold tabular-nums ${t.quantityChange > 0 ? "text-green-700" : "text-red-600"}`}>
                            {signed(t.quantityChange)} {t.unit}
                          </span>
                        )}
                        {t.totalBefore !== null && t.totalAfter !== null && (
                          <span className="text-stone-500 tabular-nums">
                            總量 {formatQty(t.totalBefore)} → {formatQty(t.totalAfter)}
                          </span>
                        )}
                        {t.note && <span className="text-stone-500">「{t.note}」</span>}
                        {t.batches.length > 0 && (
                          <button className="ml-auto text-xs text-brand-600 hover:underline" aria-expanded={open.has(t.id)} onClick={() => toggle(t.id)}>
                            {open.has(t.id) ? "收合批次明細" : `批次明細（${t.batches.length}）`}
                          </button>
                        )}
                      </div>
                      {open.has(t.id) && (
                        <ul className="mt-2 space-y-1 rounded-lg bg-stone-50 px-3 py-2 text-xs text-stone-600">
                          {t.batches.map((l) => (
                            <li key={l.id} className="flex flex-wrap gap-x-3">
                              <span>購買 {formatDate(l.purchaseDate)}</span>
                              <span>期限 {l.expiryDate ? formatDate(l.expiryDate) : "未設定"}</span>
                              {l.remainingBefore !== null && l.remainingAfter !== null ? (
                                <span className="tabular-nums">
                                  剩餘 {formatQty(l.remainingBefore)} → {formatQty(l.remainingAfter)}
                                  {l.quantityChange ? `（${signed(l.quantityChange)}）` : ""}
                                </span>
                              ) : (
                                <span>只記有無</span>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>
      )}
      {groups.length > limit && (
        <button className="btn-secondary mt-4 w-full" onClick={() => setLimit((n) => n + PAGE)}>
          顯示更多（還有 {groups.length - limit} 組）
        </button>
      )}
      <p className="mt-4 text-xs text-stone-500">異動紀錄只能查看，不能修改或刪除；要更正庫存請到食材頁使用「手動調整」。</p>
    </>
  );
}
