"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_ITEMS, isActive } from "./nav";

/** 電腦版左側選單（寬度 ≥ 1024px 時顯示） */
export function Sidebar() {
  const path = usePathname();
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-stone-200 bg-white lg:flex">
      <Link href="/" className="flex items-center gap-2.5 px-5 py-5">
        <svg viewBox="0 0 64 64" className="h-9 w-9" aria-hidden>
          <rect width="64" height="64" rx="14" fill="#326640" />
          <path d="M14 34h36a18 18 0 0 1-36 0z" fill="#fff" />
          <rect x="10" y="30" width="44" height="5" rx="2.5" fill="#fff" />
          <path d="M24 24c0-4 4-4 4-8M32 24c0-4 4-4 4-8M40 24c0-4 4-4 4-8" stroke="#e0ece2" strokeWidth="3" strokeLinecap="round" fill="none" />
        </svg>
        <span className="text-lg font-bold">小小廚助</span>
      </Link>
      <nav className="flex-1 px-3" aria-label="主選單">
        <ul className="space-y-1">
          {NAV_ITEMS.map((it) => {
            const active = isActive(path, it.href);
            return (
              <li key={it.href}>
                <Link
                  href={it.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-medium transition ${
                    active ? "bg-brand-50 text-brand-700" : "text-stone-600 hover:bg-stone-100"
                  }`}
                >
                  <span aria-hidden className={`text-lg ${active ? "" : "opacity-70 grayscale"}`}>{it.icon}</span>
                  {it.longLabel}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="space-y-1 px-3 pb-3">
        {[
          { href: "/categories", icon: "🏷️", label: "分類與標籤" },
          { href: "/settings", icon: "⚙️", label: "設定與備份" },
        ].map((it) => (
          <Link
            key={it.href}
            href={it.href}
            aria-current={isActive(path, it.href) ? "page" : undefined}
            className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium ${isActive(path, it.href) ? "bg-brand-50 text-brand-700" : "text-stone-500 hover:bg-stone-100"}`}
          >
            <span aria-hidden>{it.icon}</span>
            {it.label}
          </Link>
        ))}
      </div>
      <div className="space-y-2 border-t border-stone-200 p-4">
        <Link href="/recipes/new" className="btn-primary w-full">＋ 新增食譜</Link>
        <Link href="/inventory/new" className="btn-secondary w-full">＋ 新增食材</Link>
      </div>
    </aside>
  );
}
