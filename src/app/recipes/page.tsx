"use client";

import Link from "next/link";
import { useState } from "react";
import { Empty, PageHeader } from "@/components/ui";
import { formatQty } from "@/lib/num";
import { listRecipeCategories, listRecipes } from "@/local/queries";
import { recipeHref } from "@/local/routes";
import { useStore } from "@/local/useStore";

export default function RecipesPage() {
  const s = useStore()!;
  const [q, setQ] = useState("");
  const [c, setC] = useState("");
  const list = listRecipes(s, { q, categoryId: c ? Number(c) : undefined });
  const categories = listRecipeCategories(s);
  const filtering = !!(q || c);
  const clear = () => {
    setQ("");
    setC("");
  };

  return (
    <>
      <PageHeader title="食譜" action={<Link href="/recipes/new" className="btn-primary btn-sm">＋ 新增食譜</Link>} />
      <div className="mb-4 flex gap-2 lg:max-w-2xl">
        <input value={q} onChange={(e) => setQ(e.target.value)} className="input flex-1" placeholder="搜尋料理名稱" aria-label="搜尋料理名稱" />
        <select value={c} onChange={(e) => setC(e.target.value)} className="input w-32" aria-label="分類">
          <option value="">全部分類</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
      </div>
      {list.length === 0 ? (
        <Empty>
          {filtering ? (
            <>
              沒有符合的食譜。<button onClick={clear} className="text-brand-600 underline">清除篩選</button>
            </>
          ) : (
            <>
              還沒有食譜。<Link href="/recipes/new" className="text-brand-600 underline">新增第一道</Link>
            </>
          )}
        </Empty>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:gap-4">
          {list.map((r) => (
            <li key={r.id}>
              <Link href={recipeHref(r.id)} className="card flex items-center gap-3 hover:border-brand-500">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-2xl" aria-hidden>🍳</div>
                <div className="min-w-0">
                  <div className="truncate font-semibold">{r.name}</div>
                  <div className="text-xs text-stone-500">
                    {r.categoryName ?? "未分類"} · {formatQty(r.servings)} 人份 · {r.ingredientCount} 項食材
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
