"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { RecordUsageButton } from "@/components/RecordUsageButton";
import { Empty, PageHeader } from "@/components/ui";
import { expiryLabel, formatDate, today as todayFn } from "@/lib/dates";
import { formatQty } from "@/lib/num";
import { listIngredientCategories, listIngredientOptions, listIngredientsWithStock, type IngredientListRow } from "@/local/queries";
import { ingredientHref } from "@/local/routes";
import { useStore } from "@/local/useStore";

export default function InventoryPage() {
  const s = useStore()!;
  const params = useSearchParams();
  const [q, setQ] = useState("");
  const [c, setC] = useState("");
  const f = params.get("f");
  const filter = f === "low" || f === "expired" ? f : undefined;
  const sp = { q, c, f: filter };
  const rows = listIngredientsWithStock(s, { q, categoryId: c ? Number(c) : undefined, filter });
  const categories = listIngredientCategories(s);
  const options = listIngredientOptions(s);
  const grouped = categories.map((c) => ({ category: c, items: rows.filter((r) => r.categoryId === c.id) })).filter((g) => g.items.length);
  const qs = (f?: string) => (f ? `/inventory?f=${f}` : "/inventory");

  return (
    <>
      <PageHeader
        title="食材庫存"
        action={
          <div className="flex gap-2">
            <Link href="/inventory/transactions" className="btn-secondary btn-sm">異動紀錄</Link>
            <Link href="/categories" className="btn-secondary btn-sm hidden sm:inline-flex">管理分類</Link>
            <Link href="/inventory/new" className="btn-primary btn-sm">＋ 新增食材</Link>
          </div>
        }
      />
      <div className="mb-3 flex gap-2 lg:max-w-2xl">
        <input value={q} onChange={(e) => setQ(e.target.value)} className="input flex-1" placeholder="搜尋食材名稱" aria-label="搜尋食材名稱" />
        <select value={c} onChange={(e) => setC(e.target.value)} className="input w-28" aria-label="分類">
          <option value="">全部分類</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        <Link href={qs()} className={`chip px-3 py-1.5 ${!filter ? "bg-stone-800 text-white" : "bg-stone-200 text-stone-700"}`}>全部</Link>
        <Link href={qs("low")} className={`chip px-3 py-1.5 ${filter === "low" ? "bg-stone-800 text-white" : "bg-stone-200 text-stone-700"}`}>只看低庫存</Link>
        <Link href={qs("expired")} className={`chip px-3 py-1.5 ${filter === "expired" ? "bg-stone-800 text-white" : "bg-stone-200 text-stone-700"}`}>只看有過期</Link>
        <span className="flex-1" />
        <RecordUsageButton options={options} className="btn-secondary btn-sm" />
      </div>

      {grouped.length === 0 ? null : <DesktopTable groups={grouped} />}

      {grouped.length === 0 ? (
        <Empty>
          {sp.q || sp.c || filter ? (
            <>沒有符合的食材。<Link href="/inventory" onClick={() => { setQ(""); setC(""); }} className="text-brand-600 underline">清除篩選</Link></>
          ) : (
            <>還沒有食材。<Link href="/inventory/new" className="text-brand-600 underline">新增第一項</Link></>
          )}
        </Empty>
      ) : (
        <div className="space-y-4 lg:hidden">
          {grouped.map((g) => (
            <section key={g.category.id}>
              <h2 className="mb-1.5 px-1 text-sm font-semibold text-stone-500">{g.category.name}</h2>
              <ul className="card divide-y divide-stone-100 p-0">
                {g.items.map((r) => (
                  <li key={r.id}>
                    <Link href={ingredientHref(r.id)} className="flex items-center gap-3 px-4 py-3 hover:bg-stone-50">
                      <span className="flex-1 font-medium">{r.name}</span>
                      <Badges r={r} />
                      <span className="min-w-[4.5rem] text-right font-semibold tabular-nums">
                        {r.trackingMode === "quantity" ? (
                          `${formatQty(r.stock.available)} ${r.baseUnit}`
                        ) : r.stock.hasAvailable ? (
                          <span className="text-green-700">有</span>
                        ) : (
                          <span className="text-red-600">已用完</span>
                        )}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </>
  );
}

function Badges({ r }: { r: IngredientListRow }) {
  return (
    <span className="flex flex-wrap justify-end gap-1 lg:justify-start">
      {r.isLow && <span className="chip bg-orange-100 text-orange-800">🔻低庫存</span>}
      {r.stock.expiredBatchCount > 0 && (
        <span className="chip bg-red-100 text-red-700">
          ⚠️{r.trackingMode === "quantity" ? `另有 ${formatQty(r.stock.expiredQuantity)} 過期` : "有過期品"}
        </span>
      )}
      {r.expiringSoon && <span className="chip bg-yellow-100 text-yellow-800">⏰快到期</span>}
      {r.inShoppingList && <span className="chip bg-blue-50 text-blue-700">🛒</span>}
    </span>
  );
}

type Group = { category: { id: number; name: string }; items: IngredientListRow[] };

/** 電腦版：表格一次看到分類、庫存、最近期限與狀態 */
function DesktopTable({ groups }: { groups: Group[] }) {
  const today = todayFn();
  return (
    <div className="card hidden overflow-hidden p-0 lg:block">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-stone-200 bg-stone-50 text-xs font-semibold text-stone-500">
          <tr>
            <th className="px-5 py-3">食材</th>
            <th className="px-3 py-3">分類</th>
            <th className="px-3 py-3 text-right">可用庫存</th>
            <th className="px-3 py-3">最低庫存</th>
            <th className="px-3 py-3">最近期限</th>
            <th className="px-5 py-3">狀態</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-100">
          {groups.flatMap((g) =>
            g.items.map((r) => (
              <tr key={r.id} className="group relative hover:bg-stone-50">
                <td className="px-5 py-3 font-medium">
                  <Link href={ingredientHref(r.id)} className="after:absolute after:inset-0 group-hover:underline">{r.name}</Link>
                </td>
                <td className="px-3 py-3 text-stone-500">{g.category.name}</td>
                <td className="px-3 py-3 text-right font-semibold tabular-nums">
                  {r.trackingMode === "quantity" ? (
                    <>{formatQty(r.stock.available)} <span className="font-normal text-stone-500">{r.baseUnit}</span></>
                  ) : r.stock.hasAvailable ? (
                    <span className="text-green-700">有</span>
                  ) : (
                    <span className="text-red-600">已用完</span>
                  )}
                </td>
                <td className="px-3 py-3 text-stone-500">
                  {r.trackingMode === "quantity" ? (r.minStock !== null ? `${formatQty(r.minStock)} ${r.baseUnit}` : "—") : r.notifyWhenOut ? "用完提醒" : "—"}
                </td>
                <td className="px-3 py-3 text-stone-500">
                  {r.stock.nearestExpiry ? `${formatDate(r.stock.nearestExpiry)}（${expiryLabel(r.stock.nearestExpiry, today)}）` : "—"}
                </td>
                <td className="px-5 py-3">
                  <Badges r={r} />
                </td>
              </tr>
            )),
          )}
        </tbody>
      </table>
    </div>
  );
}
