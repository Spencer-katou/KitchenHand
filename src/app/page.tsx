"use client";

import Link from "next/link";
import { AddToShoppingButton } from "@/components/BatchActions";
import { RecordUsageButton } from "@/components/RecordUsageButton";
import { formatQty } from "@/lib/num";
import { getDashboard, listIngredientOptions } from "@/local/queries";
import { ingredientHref, recipeHref } from "@/local/routes";
import { useStore } from "@/local/useStore";

export default function HomePage() {
  const s = useStore()!;
  const d = getDashboard(s);
  const options = listIngredientOptions(s);
  const needsAttention = d.expiry.expired + d.expiry.today + d.expiry.soon;

  return (
    <div className="pt-4 lg:pt-8">
      <h1 className="mb-4 text-2xl font-bold lg:mb-6 lg:text-3xl"><span className="lg:hidden">廚房管家</span><span className="hidden lg:inline">首頁</span></h1>

      {s.ingredients.length === 0 && s.recipes.length === 0 && (
        <section className="card mb-4 border-brand-100 bg-brand-50/60 lg:mb-6 lg:p-6">
          <h2 className="mb-1 text-lg font-bold">歡迎使用廚房管家 👋</h2>
          <p className="mb-3 text-sm text-stone-600">資料會存在這個瀏覽器裡。可以先新增家裡的食材，或載入示範資料試用看看。</p>
          <div className="flex flex-wrap gap-2">
            <Link href="/inventory/new" className="btn-primary">＋ 新增第一項食材</Link>
            <Link href="/recipes/new" className="btn-secondary">＋ 新增食譜</Link>
            <Link href="/settings" className="btn-secondary">載入示範資料</Link>
          </div>
        </section>
      )}

      <div className="space-y-4 lg:grid lg:grid-cols-3 lg:items-start lg:gap-6 lg:space-y-0">
        {/* 左側兩欄：需要處理的事 */}
        <div className="space-y-4 lg:col-span-2 lg:space-y-6">
          <section className="card lg:p-6">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-bold lg:text-lg">保存期限提醒</h2>
              <Link href="/expiry" className="text-sm text-brand-600 hover:underline">前往管理 ›</Link>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center lg:gap-4">
              <ExpiryStat href="/expiry?tab=expired" n={d.expiry.expired} label="已過期" tone="bg-red-50 text-red-700" />
              <ExpiryStat href="/expiry?tab=today" n={d.expiry.today} label="今日到期" tone="bg-orange-50 text-orange-700" />
              <ExpiryStat href="/expiry?tab=soon" n={d.expiry.soon} label="即將到期" tone="bg-yellow-50 text-yellow-800" />
            </div>
            {needsAttention === 0 && <p className="mt-2 text-center text-sm text-stone-500">沒有需要處理的食材 👍</p>}
          </section>

          <section className="card lg:p-6">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="font-bold lg:text-lg">庫存不足</h2>
              {d.low.length > 5 && <Link href="/inventory?f=low" className="text-sm text-brand-600 hover:underline">查看全部（{d.low.length}）›</Link>}
            </div>
            {d.low.length === 0 ? (
              <p className="text-sm text-stone-500">目前沒有庫存不足的食材</p>
            ) : (
              <ul className="divide-y divide-stone-100">
                {d.low.slice(0, 5).map((r) => (
                  <li key={r.id} className="flex items-center gap-2 py-2.5">
                    <Link href={ingredientHref(r.id)} className="flex-1 hover:underline">
                      <span className="font-medium">{r.name}</span>
                      <span className="ml-2 text-sm text-stone-500">
                        {r.trackingMode === "quantity" ? `剩 ${formatQty(r.stock.available)}／最低 ${formatQty(r.minStock)} ${r.baseUnit}` : "已用完"}
                      </span>
                    </Link>
                    <AddToShoppingButton inList={r.inShoppingList} payload={{ ingredientId: r.id, quantity: r.suggestedQuantity, sourceType: "low_stock" }} />
                  </li>
                ))}
              </ul>
            )}
          </section>

          {d.recentRecipes.length > 0 && (
            <section className="card lg:p-6">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="font-bold lg:text-lg">近期新增食譜</h2>
                <Link href="/recipes" className="text-sm text-brand-600 hover:underline">全部食譜 ›</Link>
              </div>
              <ul className="flex flex-wrap gap-2">
                {d.recentRecipes.map((r) => (
                  <li key={r.id}>
                    <Link href={recipeHref(r.id)} className="chip bg-brand-50 px-3 py-1.5 text-sm text-brand-700 hover:bg-brand-100">📖 {r.name}</Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        {/* 右側：摘要與快速操作 */}
        <div className="space-y-4 lg:space-y-6">
          <div className="grid grid-cols-3 gap-3 lg:grid-cols-1">
            <SummaryCard href="/shopping" title="購物清單" n={d.shopping.pending} unit="項待買" extra={d.shopping.checked > 0 ? `已劃掉 ${d.shopping.checked}` : undefined} />
            <SummaryCard href="/recipes" title="食譜" n={d.recipeCount} unit="道" />
            <SummaryCard href="/inventory" title="庫存" n={d.ingredientCount} unit="種食材" />
          </div>

          <section>
            <h2 className="mb-2 px-1 text-sm font-semibold text-stone-500">快速操作</h2>
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
              <Link href="/recipes/new" className="btn-secondary">📖 新增食譜</Link>
              <Link href="/inventory/new" className="btn-secondary">🥚 新增食材</Link>
              <RecordUsageButton options={options}>🍽 記錄使用</RecordUsageButton>
              <Link href="/shopping?add=1" className="btn-secondary">🛒 新增購物項目</Link>
            </div>
          </section>

          <Link href="/settings" className="card flex items-center gap-3 text-sm hover:border-brand-500 lg:hidden">
            <span aria-hidden className="text-xl">💾</span>
            <span className="flex-1">
              <span className="block font-semibold">資料與備份</span>
              <span className="text-stone-500">資料存在這個瀏覽器，記得定期匯出備份</span>
            </span>
            <span className="text-stone-400">›</span>
          </Link>
        </div>
      </div>
    </div>
  );
}

function ExpiryStat({ href, n, label, tone }: { href: string; n: number; label: string; tone: string }) {
  return (
    <Link href={href} className={`rounded-xl py-3 transition hover:opacity-80 lg:py-5 ${n > 0 ? tone : "bg-stone-50 text-stone-400"}`}>
      <div className="text-2xl font-bold lg:text-4xl">{n}</div>
      <div className="text-xs font-medium lg:text-sm">{label}</div>
    </Link>
  );
}

function SummaryCard({ href, title, n, unit, extra }: { href: string; title: string; n: number; unit: string; extra?: string }) {
  return (
    <Link href={href} className="card text-center transition hover:border-brand-500 lg:flex lg:items-center lg:gap-4 lg:text-left">
      <div className="text-xs text-stone-500 lg:order-2 lg:flex-1 lg:text-sm">
        <span className="lg:block lg:font-semibold lg:text-stone-700">{title}</span>
        {extra && <span className="hidden text-xs lg:block">{extra}</span>}
      </div>
      <div className="text-2xl font-bold lg:order-1 lg:w-14 lg:text-center lg:text-3xl">{n}</div>
      <div className="text-xs text-stone-500 lg:order-3">{unit}</div>
    </Link>
  );
}
