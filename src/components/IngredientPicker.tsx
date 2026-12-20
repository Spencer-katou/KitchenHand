"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { IngredientOption } from "@/local/queries";

/**
 * 食材搜尋選單
 * - onCreate：找不到時顯示「建立新食材」
 * - onFreeText：找不到時顯示「直接使用這個名稱」（購物清單用）
 */
export function IngredientPicker({
  options,
  value,
  onSelect,
  onCreate,
  onFreeText,
  placeholder = "搜尋食材…",
  autoFocus,
}: {
  options: IngredientOption[];
  value: number | null;
  onSelect: (o: IngredientOption) => void;
  onCreate?: (name: string) => void;
  onFreeText?: (name: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const selected = options.find((o) => o.id === value);
  const [q, setQ] = useState(selected?.name ?? "");
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => setQ(selected?.name ?? ""), [selected?.name]);
  useEffect(() => {
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const filtered = useMemo(() => {
    const k = q.trim().toLowerCase();
    if (!k || (selected && q === selected.name)) return options.slice(0, 50);
    return options.filter((o) => o.name.toLowerCase().includes(k)).slice(0, 50);
  }, [q, options, selected]);
  const exact = options.some((o) => o.name === q.trim());

  return (
    <div ref={box} className="relative">
      <input
        className="input"
        value={q}
        placeholder={placeholder}
        autoFocus={autoFocus}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
      />
      {open && (
        <ul className="absolute z-40 mt-1 max-h-64 w-full overflow-y-auto rounded-xl border border-stone-200 bg-white py-1 shadow-lg">
          {filtered.map((o) => (
            <li key={o.id}>
              <button
                type="button"
                className="flex w-full items-center justify-between px-3 py-2.5 text-left hover:bg-stone-100"
                onClick={() => {
                  onSelect(o);
                  setQ(o.name);
                  setOpen(false);
                }}
              >
                <span>{o.name}</span>
                <span className="text-xs text-stone-400">{o.trackingMode === "quantity" ? o.baseUnit : "只記有無"}</span>
              </button>
            </li>
          ))}
          {filtered.length === 0 && !q.trim() && <li className="px-3 py-2 text-sm text-stone-400">還沒有食材</li>}
          {q.trim() && !exact && onCreate && (
            <li>
              <button type="button" className="w-full px-3 py-2.5 text-left font-medium text-brand-600 hover:bg-brand-50" onClick={() => { setOpen(false); onCreate(q.trim()); }}>
                ＋ 建立新食材「{q.trim()}」
              </button>
            </li>
          )}
          {q.trim() && !exact && onFreeText && (
            <li>
              <button type="button" className="w-full px-3 py-2.5 text-left font-medium text-stone-600 hover:bg-stone-100" onClick={() => { setOpen(false); onFreeText(q.trim()); }}>
                使用「{q.trim()}」（不連結食材）
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
