"use client";

import Link from "next/link";
import { BatchActions } from "@/components/BatchActions";
import { Empty, PageHeader } from "@/components/ui";
import { expiryLabel, formatDate } from "@/lib/dates";
import { formatQty } from "@/lib/num";
import { useSearchParams } from "next/navigation";
import { getExpiryBuckets } from "@/local/queries";
import { ingredientHref } from "@/local/routes";
import { useStore } from "@/local/useStore";

type Tab = "expired" | "today" | "soon";

export default function ExpiryPage() {
  const sp = { tab: useSearchParams().get("tab") ?? undefined };
  const b = getExpiryBuckets(useStore()!);
  const lists: Record<Tab, typeof b.expired> = { expired: b.expired, today: b.today_, soon: b.soon };
  const tab: Tab =
    sp.tab === "expired" || sp.tab === "today" || sp.tab === "soon"
      ? sp.tab
      : b.expired.length
        ? "expired"
        : b.today_.length
          ? "today"
          : "soon";
  const tabs: { key: Tab; label: string; tone: string }[] = [
    { key: "expired", label: "已過期", tone: "text-red-600" },
    { key: "today", label: "今日到期", tone: "text-orange-600" },
    { key: "soon", label: `即將到期（${b.warningDays} 天內）`, tone: "text-yellow-700" },
  ];
  const list = lists[tab];

  return (
    <>
      <PageHeader title="保存期限管理" />
      <nav className="mb-4 flex rounded-xl bg-stone-200/70 p-1 lg:hidden" aria-label="分類">
        {tabs.map((t) => (
          <Link
            key={t.key}
            href={`/expiry?tab=${t.key}`}
            aria-current={tab === t.key ? "page" : undefined}
            className={`flex-1 rounded-lg py-2 text-center text-xs font-semibold sm:text-sm ${tab === t.key ? "bg-white shadow-sm" : "text-stone-500"}`}
          >
            {t.label}
            <span className={`ml-1 ${t.tone}`}>{lists[t.key].length}</span>
          </Link>
        ))}
      </nav>
      {/* 手機：分頁切換 */}
      <div className="lg:hidden">
        <BatchList rows={list} tone={tab} today={b.today} />
      </div>
      {/* 電腦：三欄並排 */}
      <div className="hidden gap-5 lg:grid lg:grid-cols-3">
        {tabs.map((t) => (
          <section key={t.key}>
            <h2 className="mb-3 flex items-center gap-2 text-lg font-bold">
              {t.label}
              <span className={`rounded-full bg-white px-2 text-base ring-1 ring-stone-200 ${t.tone}`}>{lists[t.key].length}</span>
            </h2>
            <BatchList rows={lists[t.key]} tone={t.key} today={b.today} />
          </section>
        ))}
      </div>
      <p className="mt-4 text-xs text-stone-500">沒有設定保存期限的食材不會出現在這裡。已過期的批次不算可用庫存。</p>
    </>
  );
}

type Row = Awaited<ReturnType<typeof getExpiryBuckets>>["expired"][number];

function BatchList({ rows, tone, today }: { rows: Row[]; tone: Tab; today: string }) {
  if (rows.length === 0) return <Empty>這裡沒有食材 🎉</Empty>;
  const color = tone === "expired" ? "text-red-600" : tone === "today" ? "text-orange-600" : "text-yellow-700";
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.batchId} className="card">
          <div className="flex items-start justify-between gap-2 lg:flex-col">
            <div className="min-w-0">
              <Link href={ingredientHref(r.ingredientId)} className="font-semibold underline-offset-2 hover:underline">{r.name}</Link>
              <div className="text-sm text-stone-500">
                {r.trackingMode === "quantity" ? `剩 ${formatQty(r.remaining)} ${r.baseUnit}` : "只記有無"} · 購買 {formatDate(r.purchaseDate)}
              </div>
              <div className={`text-sm font-semibold ${color}`}>
                {formatDate(r.expiryDate)}（{expiryLabel(r.expiryDate, today)}）
              </div>
            </div>
            <BatchActions batchId={r.batchId} name={r.name} remaining={r.remaining} unit={r.baseUnit} trackingMode={r.trackingMode} expiryDate={r.expiryDate} />
          </div>
        </li>
      ))}
    </ul>
  );
}
