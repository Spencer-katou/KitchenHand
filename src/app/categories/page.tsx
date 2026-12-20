"use client";

import { useState } from "react";
import { useToast } from "@/components/Toast";
import { PageHeader } from "@/components/ui";
import type { ActionResult } from "@/lib/errors";
import {
  addCategoryAction,
  deleteCategoryAction,
  deleteTagAction,
  moveCategoryAction,
  renameCategoryAction,
  renameTagAction,
} from "@/local/actions";
import { listCategoriesWithCounts, listTags } from "@/local/queries";
import { useStore } from "@/local/useStore";

type Row = { id: number; name: string; count: number; isFallback?: boolean };

export default function CategoriesPage() {
  const s = useStore()!;
  const toast = useToast();
  const { recipe, ingredient } = listCategoriesWithCounts(s);
  const tags = listTags(s);

  const run = async <T,>(p: Promise<ActionResult<T>>, ok?: (d: T) => string) => {
    const r = await p;
    if (!r.ok) toast(r.error, "error");
    else if (ok) toast(ok(r.data));
    return r.ok;
  };

  return (
    <>
      <PageHeader title="分類與標籤管理" />
      <div className="space-y-5 lg:grid lg:grid-cols-3 lg:items-start lg:gap-6 lg:space-y-0">
        <Section
          title="食譜分類"
          hint="刪除分類後，其中的食譜會變成「未分類」。"
          unit="道"
          rows={recipe}
          sortable
          onAdd={(n) => run(addCategoryAction("recipe", n), () => `已新增分類「${n}」`)}
          onRename={(r, n) => run(renameCategoryAction("recipe", r.id, n), () => "已改名")}
          onMove={(r, d) => run(moveCategoryAction("recipe", r.id, d))}
          onDelete={(r) =>
            confirm(`刪除食譜分類「${r.name}」？${r.count ? `\n其中 ${r.count} 道食譜會變成「未分類」。` : ""}`) &&
            run(deleteCategoryAction("recipe", r.id), () => `已刪除「${r.name}」`)
          }
        />
        <Section
          title="食材分類"
          hint="刪除分類後，其中的食材會移到「其他」。「其他」不能刪除。"
          unit="種"
          rows={ingredient}
          sortable
          onAdd={(n) => run(addCategoryAction("ingredient", n), () => `已新增分類「${n}」`)}
          onRename={(r, n) => run(renameCategoryAction("ingredient", r.id, n), () => "已改名")}
          onMove={(r, d) => run(moveCategoryAction("ingredient", r.id, d))}
          onDelete={(r) =>
            confirm(`刪除食材分類「${r.name}」？${r.count ? `\n其中 ${r.count} 種食材會移到「其他」。` : ""}`) &&
            run(deleteCategoryAction("ingredient", r.id), (d) => `已刪除「${r.name}」${r.count ? `，食材已移到「${d.fallbackName}」` : ""}`)
          }
        />
        <Section
          title="標籤"
          hint="新標籤在編輯食譜時加入。刪除標籤會從所有食譜移除。"
          unit="道"
          rows={tags}
          prefix="#"
          onRename={(r, n) => run(renameTagAction(r.id, n), () => "已改名")}
          onDelete={(r) =>
            confirm(`刪除標籤「#${r.name}」？${r.count ? `\n會從 ${r.count} 道食譜移除。` : ""}`) && run(deleteTagAction(r.id), () => `已刪除「#${r.name}」`)
          }
        />
      </div>
    </>
  );
}

function Section({
  title,
  hint,
  unit,
  rows,
  sortable,
  prefix = "",
  onAdd,
  onRename,
  onMove,
  onDelete,
}: {
  title: string;
  hint: string;
  unit: string;
  rows: Row[];
  sortable?: boolean;
  prefix?: string;
  onAdd?: (name: string) => Promise<boolean>;
  onRename: (r: Row, name: string) => Promise<boolean>;
  onMove?: (r: Row, dir: -1 | 1) => Promise<boolean>;
  onDelete: (r: Row) => unknown;
}) {
  const [editing, setEditing] = useState<number | null>(null);
  const [draft, setDraft] = useState("");
  const [newName, setNewName] = useState("");

  const saveRename = async (r: Row) => {
    if (!draft.trim() || draft.trim() === r.name) return setEditing(null);
    if (await onRename(r, draft)) setEditing(null);
  };

  return (
    <section className="card" aria-label={title}>
      <h2 className="font-bold">{title}</h2>
      <p className="mb-3 text-xs text-stone-500">{hint}</p>
      {rows.length === 0 ? (
        <p className="rounded-xl bg-stone-50 px-3 py-4 text-center text-sm text-stone-500">還沒有{title}</p>
      ) : (
        <ul className="divide-y divide-stone-100">
          {rows.map((r, i) => (
            <li key={r.id} className="flex items-center gap-1 py-1.5">
              {editing === r.id ? (
                <input
                  className="input flex-1 py-1.5"
                  value={draft}
                  autoFocus
                  aria-label={`${r.name}的新名稱`}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) saveRename(r);
                    if (e.key === "Escape") setEditing(null);
                  }}
                  onBlur={() => saveRename(r)}
                />
              ) : (
                <span className="flex-1 truncate">
                  {prefix}
                  {r.name}
                  {r.isFallback && <span className="chip ml-1.5 bg-stone-100 text-stone-500">預設</span>}
                  <span className="ml-2 text-xs text-stone-400">
                    {r.count} {unit}
                  </span>
                </span>
              )}
              {sortable && onMove && (
                <>
                  <button className="btn-ghost btn-sm" aria-label={`${r.name}上移`} disabled={i === 0} onClick={() => onMove(r, -1)}>↑</button>
                  <button className="btn-ghost btn-sm" aria-label={`${r.name}下移`} disabled={i === rows.length - 1} onClick={() => onMove(r, 1)}>↓</button>
                </>
              )}
              <button
                className="btn-ghost btn-sm"
                aria-label={`${r.name}改名`}
                onClick={() => {
                  setEditing(r.id);
                  setDraft(r.name);
                }}
              >
                ✎
              </button>
              {!r.isFallback && (
                <button className="btn-ghost btn-sm text-red-600" aria-label={`刪除${r.name}`} onClick={() => onDelete(r)}>✕</button>
              )}
            </li>
          ))}
        </ul>
      )}
      {onAdd && (
        <form
          className="mt-3 flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (newName.trim() && (await onAdd(newName.trim()))) setNewName("");
          }}
        >
          <input className="input flex-1" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={`新增${title}`} aria-label={`新增${title}`} />
          <button className="btn-secondary" disabled={!newName.trim()}>新增</button>
        </form>
      )}
    </section>
  );
}
