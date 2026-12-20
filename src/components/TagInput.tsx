"use client";

import { useState } from "react";

/** 標籤輸入：輸入後按 Enter 或逗號加入，可從既有標籤點選 */
export function TagInput({ value, onChange, suggestions }: { value: string[]; onChange: (v: string[]) => void; suggestions: string[] }) {
  const [text, setText] = useState("");
  const add = (raw: string) => {
    const names = raw
      .split(/[,，、]/)
      .map((x) => x.trim().replace(/^#/, ""))
      .filter(Boolean);
    const next = [...value];
    for (const n of names) if (!next.includes(n) && n.length <= 30) next.push(n);
    onChange(next);
    setText("");
  };
  const unused = suggestions.filter((t) => !value.includes(t));
  return (
    <div>
      <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-2 py-1.5 focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-100">
        {value.map((t) => (
          <span key={t} className="chip bg-brand-50 py-1 text-brand-700">
            #{t}
            <button type="button" aria-label={`移除標籤${t}`} className="ml-0.5 text-brand-700/70 hover:text-red-600" onClick={() => onChange(value.filter((x) => x !== t))}>
              ✕
            </button>
          </span>
        ))}
        <input
          className="min-w-[8rem] flex-1 bg-transparent px-1 py-1 text-base outline-none"
          value={text}
          placeholder={value.length ? "" : "輸入標籤後按 Enter，例如：便當、快速"}
          aria-label="新增標籤"
          onChange={(e) => (/[,，、]/.test(e.target.value) ? add(e.target.value) : setText(e.target.value))}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (text.trim()) add(text);
            } else if (e.key === "Backspace" && !text && value.length) onChange(value.slice(0, -1));
          }}
          onBlur={() => text.trim() && add(text)}
        />
      </div>
      {unused.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {unused.slice(0, 12).map((t) => (
            <button key={t} type="button" className="chip bg-stone-100 text-stone-600 hover:bg-stone-200" onClick={() => onChange([...value, t])}>
              ＋{t}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
