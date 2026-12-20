"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AddBatchButton, AddToShoppingButton, BatchActions } from "@/components/BatchActions";
import { AdjustStockButton, DeleteIngredientButton } from "@/components/InventoryManage";
import { RecordUsageButton } from "@/components/RecordUsageButton";
import { NotFoundBox, PageHeader } from "@/components/ui";
import { expiryLabel, formatDate } from "@/lib/dates";
import { formatQty } from "@/lib/num";
import { getIngredientDetail, listIngredientOptions } from "@/local/queries";
import { ingredientEditHref, recipeHref } from "@/local/routes";
import { useStore } from "@/local/useStore";

const TYPE_LABEL: Record<string, string> = {
  purchase: "購買新增",
  usage: "食材使用",
  adjustment: "手動調整",
  discard: "丟棄",
  mark_out: "標記用完",
  delete: "刪除食材",
};
const STATUS_LABEL = { active: "使用中", depleted: "已用完", discarded: "已丟棄" } as const;

export default function IngredientDetailPage() {
  const id = Number(useSearchParams().get("id"));
  const s = useStore()!;
  const d = getIngredientDetail(s, id);
  if (!d) return <NotFoundBox back="/inventory" what="這項食材" />;
  const options = listIngredientOptions(s);
  const option = options.find((o) => o.id === d.ingredient.id)!;
  const { ingredient: ing, stock } = d;
  const isQty = ing.trackingMode === "quantity";
  const active = d.batches.filter((b) => b.status === "active");
  const closed = d.batches.filter((b) => b.status !== "active");
  const suggested = isQty && ing.minStock !== null ? Math.max(ing.minStock - stock.available, 0) || null : null;

  return (
    <>
      <PageHeader
        title={ing.name}
        back="/inventory"
        action={
          <div className="flex gap-1">
            <DeleteIngredientButton ingredientId={ing.id} name={ing.name} hasStock={d.batches.some((b) => b.status === "active")} />
            <Link href={ingredientEditHref(ing.id)} className="btn-secondary btn-sm">編輯</Link>
          </div>
        }
      />

      <div className="lg:grid lg:grid-cols-5 lg:items-start lg:gap-6">
      <div className="lg:col-span-3">
      <section className="card mb-4">
        <div className="text-sm text-stone-500">
          {d.category?.name} · {isQty ? `計量（${ing.baseUnit}）` : "只記有無"}
          {isQty && ing.minStock !== null && ` · 最低庫存 ${formatQty(ing.minStock)} ${ing.baseUnit}`}
        </div>
        <div className="mt-2 text-3xl font-bold">
          {isQty ? (
            <>
              {formatQty(stock.available)} <span className="text-lg font-medium">{ing.baseUnit}</span>
            </>
          ) : stock.hasAvailable ? (
            <span className="text-green-700">有</span>
          ) : (
            <span className="text-red-600">已用完</span>
          )}
          {d.isLow && <span className="chip ml-2 bg-orange-100 align-middle text-orange-800">🔻低庫存</span>}
        </div>
        {stock.expiredBatchCount > 0 && (
          <p className="mt-1 text-sm text-red-600">
            ⚠️ 另有 {isQty ? `${formatQty(stock.expiredQuantity)} ${ing.baseUnit}` : `${stock.expiredBatchCount} 批`} 已過期，不算在可用庫存。
            <Link href="/expiry" className="ml-1 underline">前往處理</Link>
          </p>
        )}
        {ing.note && <p className="mt-2 whitespace-pre-wrap text-sm text-stone-600">{ing.note}</p>}
        <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-3">
          <RecordUsageButton options={options} presetIngredientId={ing.id}>{isQty ? "記錄使用" : "標記用完"}</RecordUsageButton>
          <AddBatchButton option={option} today={d.today} />
          {isQty && <AdjustStockButton ingredientId={ing.id} name={ing.name} unit={ing.baseUnit ?? ""} available={stock.available} />}
          <div className={isQty ? "" : "col-span-2 lg:col-span-1"}>
            <AddToShoppingButton
              className="btn-secondary w-full"
              inList={d.inShoppingList}
              payload={{ ingredientId: ing.id, quantity: suggested, sourceType: "manual" }}
            />
          </div>
        </div>
      </section>

      <section className="mb-4">
        <h2 className="mb-1.5 px-1 text-sm font-semibold text-stone-500">批次（依保存期限排序）</h2>
        {active.length === 0 ? (
          <p className="card text-center text-sm text-stone-500">目前沒有庫存</p>
        ) : (
          <ul className="space-y-2">
            {active.map((b) => {
              const expired = !!b.expiryDate && b.expiryDate < d.today;
              return (
                <li key={b.id} className={`card ${expired ? "border-red-200 bg-red-50/50" : ""}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-sm">
                      <div className="font-semibold">
                        {isQty ? `剩 ${formatQty(b.remainingQuantity)} / ${formatQty(b.purchasedQuantity)} ${ing.baseUnit}` : "使用中"}
                      </div>
                      <div className="text-stone-500">購買 {formatDate(b.purchaseDate)}</div>
                      <div className={expired ? "font-semibold text-red-600" : "text-stone-500"}>
                        期限 {b.expiryDate ? `${formatDate(b.expiryDate)}（${expiryLabel(b.expiryDate, d.today)}）` : "未設定"}
                      </div>
                    </div>
                    <BatchActions batchId={b.id} name={ing.name} remaining={b.remainingQuantity} unit={ing.baseUnit} trackingMode={ing.trackingMode} allowUse={expired} expiryDate={b.expiryDate} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {closed.length > 0 && (
          <details className="mt-2">
            <summary className="cursor-pointer px-1 text-sm text-stone-500">已用完／丟棄的批次（{closed.length}）</summary>
            <ul className="mt-2 space-y-1 text-sm text-stone-500">
              {closed.map((b) => (
                <li key={b.id} className="rounded-lg bg-stone-100 px-3 py-2">
                  {STATUS_LABEL[b.status]} · 購買 {formatDate(b.purchaseDate)}
                  {isQty && ` · ${formatQty(b.purchasedQuantity)} ${ing.baseUnit}`}
                  {b.expiryDate && ` · 期限 ${formatDate(b.expiryDate)}`}
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      </div>
      <div className="lg:col-span-2">
      <section className="mb-4">
        <div className="mb-1.5 flex items-center justify-between px-1">
          <h2 className="text-sm font-semibold text-stone-500">最近異動</h2>
          <Link href={`/inventory/transactions?ingredient=${ing.id}`} className="text-sm text-brand-600 hover:underline">查看全部 ›</Link>
        </div>
        <ul className="card divide-y divide-stone-100 p-0 text-sm">
          {d.transactions.map((t) => (
            <li key={t.id} className="flex items-center gap-2 px-4 py-2.5">
              <span className="w-20 shrink-0 text-stone-500">{TYPE_LABEL[t.type]}</span>
              <span className="flex-1 truncate text-stone-500">
                {t.recipeName && `「${t.recipeName}」`}
                {t.note}
                <span className="ml-1 text-xs">{new Date(t.createdAt).toLocaleString("zh-TW", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
              </span>
              {t.quantityChange !== null && (
                <span className={`font-semibold tabular-nums ${t.quantityChange >= 0 ? "text-green-700" : "text-red-600"}`}>
                  {t.quantityChange >= 0 ? "+" : ""}
                  {formatQty(t.quantityChange)}
                </span>
              )}
            </li>
          ))}
          {d.transactions.length === 0 && <li className="px-4 py-4 text-center text-stone-500">還沒有異動紀錄</li>}
        </ul>
      </section>

      {d.usedIn.length > 0 && (
        <section>
          <h2 className="mb-1.5 px-1 text-sm font-semibold text-stone-500">使用這項食材的食譜</h2>
          <div className="flex flex-wrap gap-2">
            {d.usedIn.map((r) => (
              <Link key={r.id} href={recipeHref(r.id)} className="chip bg-white px-3 py-1.5 text-sm shadow-sm ring-1 ring-stone-200">📖 {r.name}</Link>
            ))}
          </div>
        </section>
      )}
      </div>
      </div>
    </>
  );
}
