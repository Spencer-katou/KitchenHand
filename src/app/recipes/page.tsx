"use client";

import Link from "next/link";
import { useState } from "react";
import { StoredImage } from "@/components/ImageField";
import { Empty, PageHeader } from "@/components/ui";
import { formatQty } from "@/lib/num";
import { listRecipeCategories, listRecipes, listTags } from "@/local/queries";
import { recipeHref } from "@/local/routes";
import { useStore } from "@/local/useStore";

export default function RecipesPage() {
  const s = useStore()!;
  const [q, setQ] = useState("");
  const [c, setC] = useState("");
  const [tagIds, setTagIds] = useState<number[]>([]);
  const tags = listTags(s).filter((t) => t.count > 0 || tagIds.includes(t.id));
  const list = listRecipes(s, { q, categoryId: c ? Number(c) : undefined, tagIds });
  const categories = listRecipeCategories(s);
  const filtering = !!(q || c || tagIds.length);
  const clear = () => {
    setQ("");
    setC("");
    setTagIds([]);
  };
  const toggleTag = (id: number) => setTagIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  return (
    <>
      <PageHeader
        title="食譜"
        action={
          <div className="flex gap-2">
            <Link href="/categories" className="btn-secondary btn-sm">管理分類與標籤</Link>
            <Link href="/recipes/new" className="btn-primary btn-sm">＋ 新增食譜</Link>
          </div>
        }
      />
      <div className="mb-3 flex gap-2 lg:max-w-2xl">
        <input value={q} onChange={(e) => setQ(e.target.value)} className="input flex-1" placeholder="搜尋料理名稱" aria-label="搜尋料理名稱" />
        <select value={c} onChange={(e) => setC(e.target.value)} className="input w-32" aria-label="分類">
          <option value="">全部分類</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
      </div>
      {tags.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-1.5" role="group" aria-label="標籤篩選">
          <span className="mr-1 text-xs text-stone-500">標籤：</span>
          {tags.map((t) => {
            const on = tagIds.includes(t.id);
            return (
              <button
                key={t.id}
                aria-pressed={on}
                onClick={() => toggleTag(t.id)}
                className={`chip px-2.5 py-1 text-sm ${on ? "bg-brand-600 text-white" : "bg-stone-200/70 text-stone-700 hover:bg-stone-200"}`}
              >
                #{t.name}
              </button>
            );
          })}
          {tagIds.length > 1 && <span className="text-xs text-stone-500">（需符合全部選取的標籤）</span>}
          {filtering && <button onClick={clear} className="btn-ghost btn-sm">清除篩選</button>}
        </div>
      )}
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
              <Link href={recipeHref(r.id)} className="card flex h-full items-center gap-3 hover:border-brand-500">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-brand-50 text-2xl">
                  {r.imageUrl ? <StoredImage refId={r.imageUrl} alt="" className="h-full w-full object-cover" /> : <span aria-hidden>🍳</span>}
                </div>
                <div className="min-w-0">
                  <div className="truncate font-semibold">{r.name}</div>
                  <div className="text-xs text-stone-500">
                    {r.categoryName ?? "未分類"} · {formatQty(r.servings)} 人份 · {r.ingredientCount} 項食材
                  </div>
                  {r.tags.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {r.tags.slice(0, 4).map((t) => (
                        <span key={t} className="chip bg-stone-100 text-stone-600">#{t}</span>
                      ))}
                      {r.tags.length > 4 && <span className="chip text-stone-400">+{r.tags.length - 4}</span>}
                    </div>
                  )}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
