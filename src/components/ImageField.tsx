"use client";

import { useEffect, useRef, useState } from "react";
import { getImageUrl, isImageRef, saveImage } from "@/local/images";
import { useToast } from "./Toast";

/** 顯示存在瀏覽器裡的圖片 */
export function StoredImage({ refId, alt, className = "" }: { refId: string | null | undefined; alt: string; className?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setUrl(null);
    if (isImageRef(refId)) getImageUrl(refId).then((u) => alive && setUrl(u)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [refId]);
  if (!url) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={alt} className={className} />;
}

/** 選擇圖片：自動壓縮後存入瀏覽器，回傳參照 */
export function ImageField({
  value,
  onChange,
  label,
  compact,
}: {
  value: string | null;
  onChange: (ref: string | null) => void;
  label: string;
  compact?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast("請選擇圖片檔", "error");
    setBusy(true);
    try {
      onChange(await saveImage(file));
    } catch (e) {
      toast(e instanceof Error ? e.message : "圖片儲存失敗", "error");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <div>
      <input ref={input} type="file" accept="image/*" className="hidden" aria-label={label} onChange={(e) => pick(e.target.files?.[0])} />
      {value ? (
        <div className="relative inline-block">
          <StoredImage refId={value} alt={label} className={`rounded-xl border border-stone-200 object-cover ${compact ? "h-24 w-32" : "h-44 w-full max-w-sm"}`} />
          <div className="mt-1.5 flex gap-1.5">
            <button type="button" className="btn-secondary btn-sm" onClick={() => input.current?.click()} disabled={busy}>更換</button>
            <button type="button" className="btn-ghost btn-sm text-red-600" onClick={() => onChange(null)}>移除圖片</button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className={`flex items-center justify-center gap-2 rounded-xl border-2 border-dashed border-stone-300 text-sm text-stone-500 hover:border-brand-500 hover:text-brand-700 ${compact ? "px-3 py-2" : "h-28 w-full max-w-sm"}`}
          onClick={() => input.current?.click()}
          disabled={busy}
        >
          {busy ? "處理中…" : <>📷 {label}</>}
        </button>
      )}
    </div>
  );
}
