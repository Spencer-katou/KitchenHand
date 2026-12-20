"use client";

import Link from "next/link";
import { useEffect, type ReactNode } from "react";

export function PageHeader({ title, back, action }: { title: string; back?: string; action?: ReactNode }) {
  return (
    <header className="sticky top-0 z-20 -mx-4 mb-4 flex items-center gap-2 border-b border-stone-200 bg-stone-50/95 px-4 py-3 backdrop-blur lg:-mx-8 lg:mb-6 lg:px-8 lg:py-5">
      {back && (
        <Link href={back} className="btn-ghost -ml-2" aria-label="返回">
          <span aria-hidden className="text-xl">‹</span>
        </Link>
      )}
      <h1 className="flex-1 truncate text-lg font-bold lg:text-2xl">{title}</h1>
      {action}
    </header>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-2xl bg-white shadow-xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-stone-200 px-4 py-3">
          <h2 className="text-base font-bold">{title}</h2>
          <button className="btn-ghost btn-sm" onClick={onClose} aria-label="關閉">
            ✕
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-4">{children}</div>
        {footer && <div className="flex gap-2 border-t border-stone-200 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div>}
      </div>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-2xl border border-dashed border-stone-300 px-4 py-10 text-center text-sm text-stone-500">{children}</div>;
}

export function ErrorText({ children }: { children?: ReactNode }) {
  if (!children) return null;
  return <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{children}</p>;
}

export function Tabs<T extends string>({
  value,
  onChange,
  items,
  className = "",
}: {
  value: T;
  onChange: (v: T) => void;
  items: { value: T; label: ReactNode }[];
  className?: string;
}) {
  return (
    <div className={`mb-4 flex rounded-xl bg-stone-200/70 p-1 ${className}`} role="tablist">
      {items.map((it) => (
        <button
          key={it.value}
          role="tab"
          aria-selected={value === it.value}
          onClick={() => onChange(it.value)}
          className={`flex-1 rounded-lg py-2 text-sm font-semibold transition ${
            value === it.value ? "bg-white text-stone-900 shadow-sm" : "text-stone-500"
          }`}
        >
          {it.label}
        </button>
      ))}
    </div>
  );
}

/** 數字輸入：空字串代表 null */
export function NumberInput({
  value,
  onChange,
  placeholder,
  className = "",
  min = 0,
  step = "any",
  ariaLabel,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  placeholder?: string;
  className?: string;
  min?: number;
  step?: string;
  ariaLabel?: string;
}) {
  return (
    <input
      type="number"
      inputMode="decimal"
      min={min}
      step={step}
      aria-label={ariaLabel}
      className={`input ${className}`}
      value={value ?? ""}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
    />
  );
}

/** 電腦版並排欄位的標題（手機版用分頁切換，所以隱藏） */
export function ColumnTitle({ children }: { children: ReactNode }) {
  return <h2 className="mb-3 hidden text-lg font-bold lg:block">{children}</h2>;
}

export function NotFoundBox({ back, what }: { back: string; what: string }) {
  return (
    <div className="py-20 text-center">
      <p className="mb-4 text-lg font-semibold">找不到{what}，可能已被刪除</p>
      <Link href={back} className="btn-primary">返回列表</Link>
    </div>
  );
}
