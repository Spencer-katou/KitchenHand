"use client";

import { useEffect, useRef, useState } from "react";
import { useToast } from "@/components/Toast";
import { ErrorText, NumberInput, PageHeader } from "@/components/ui";
import { updateSettingsAction } from "@/local/actions";
import { cleanupImages, exportImages, imageStats, replaceImages } from "@/local/images";
import { today } from "@/lib/dates";
import { loadDemoInto } from "@/local/demo";
import { isPersistent, mutate, replaceAll } from "@/local/store";
import { initialState, isState, type State } from "@/local/types";
import { useStore } from "@/local/useStore";

const LAST_EXPORT_KEY = "kitchen.lastExport";

function readLastExport() {
  try {
    return localStorage.getItem(LAST_EXPORT_KEY);
  } catch {
    return null;
  }
}

export default function SettingsPage() {
  const s = useStore()!;
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [lastExport, setLastExport] = useState<string | null>(null);
  const [usage, setUsage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<(State & { images?: Record<string, string> }) | null>(null);
  const [days, setDays] = useState<number | null>(s.settings.expiryWarningDays);
  const [images, setImages] = useState<{ count: number; bytes: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const empty = s.ingredients.length === 0 && s.recipes.length === 0;

  useEffect(() => {
    imageStats().then(setImages).catch(() => {});
  }, [s.savedAt]);

  useEffect(() => {
    setLastExport(readLastExport());
    navigator.storage
      ?.estimate?.()
      .then((e) => e.usage !== undefined && setUsage(`${(e.usage / 1024).toFixed(0)} KB`))
      .catch(() => {});
  }, [s.savedAt]);

  const saveDays = async () => {
    if (days === null) return;
    const r = await updateSettingsAction(days);
    if (!r.ok) return toast(r.error, "error");
    toast(`已設定：剩 ${days} 天內算「即將到期」`);
  };

  const exportData = async () => {
    setBusy(true);
    let imgs: Record<string, string> = {};
    try {
      imgs = await exportImages(s);
    } catch {
      toast("部分圖片無法匯出", "error");
    }
    setBusy(false);
    const blob = new Blob([JSON.stringify({ ...s, images: imgs }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `kitchen-backup-${today()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    const ts = new Date().toISOString();
    try {
      localStorage.setItem(LAST_EXPORT_KEY, ts);
    } catch {
      /* 忽略 */
    }
    setLastExport(ts);
    toast("已匯出備份檔");
  };

  const onPickFile = async (f: File | undefined) => {
    setError(null);
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (!isState(data)) throw new Error();
      setPendingImport(data);
    } catch {
      setError("這不是有效的備份檔，請選擇從這個系統匯出的 .json 檔");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const confirmImport = async () => {
    if (!pendingImport) return;
    const { images: imgs, ...data } = pendingImport;
    await replaceAll(data as State);
    await replaceImages(imgs);
    setImages(await imageStats());
    setPendingImport(null);
    toast("已從備份還原");
  };

  const clearAll = async () => {
    if (!confirm("確定要清除所有食譜、食材、庫存與購物清單嗎？\n\n建議先匯出備份。這個動作無法復原。")) return;
    const fresh = initialState();
    await replaceAll(fresh);
    await cleanupImages(fresh, { all: true });
    setImages(await imageStats());
    toast("已清除所有資料");
  };

  const loadDemo = async () => {
    try {
      await mutate((d) => loadDemoInto(d));
      toast("已載入示範資料");
    } catch (e) {
      toast(e instanceof Error ? e.message : "載入失敗", "error");
    }
  };

  const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString("zh-TW", { dateStyle: "medium", timeStyle: "short" }) : "從未");
  const counts = [
    ["食譜", s.recipes.length],
    ["食材", s.ingredients.filter((i) => !i.deletedAt).length],
    ["購物項目", s.shoppingItems.length],
    ["異動紀錄", s.transactions.length],
  ] as const;

  return (
    <>
      <PageHeader title="設定與備份" />
      <div className="space-y-4 lg:grid lg:max-w-4xl lg:grid-cols-2 lg:items-start lg:gap-6 lg:space-y-0">
        <section className="card space-y-3 lg:col-span-2">
          <h2 className="font-bold">資料存放在哪裡？</h2>
          <p className="text-sm leading-relaxed text-stone-600">
            所有資料都存在<b>這個瀏覽器</b>裡，不會上傳到任何伺服器。換一台電腦、換一個瀏覽器、或清除瀏覽器資料，都看不到原本的資料。
            請定期<b>匯出備份</b>，需要時可以在另一台裝置<b>匯入</b>。
          </p>
          {!isPersistent() && <ErrorText>這個瀏覽器目前無法保存資料（可能是無痕模式），關閉分頁後資料會消失。</ErrorText>}
          <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            {counts.map(([k, v]) => (
              <div key={k} className="rounded-xl bg-stone-50 px-3 py-2">
                <dt className="text-stone-500">{k}</dt>
                <dd className="text-lg font-bold">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-stone-500">
            最後修改：{fmt(s.savedAt)}
            {usage && ` · 已使用空間約 ${usage}`}
            {images && images.count > 0 && ` · 圖片 ${images.count} 張（約 ${(images.bytes / 1024 / 1024).toFixed(1)} MB）`}
          </p>
        </section>

        <section className="card space-y-3 lg:col-span-2">
          <h2 className="font-bold">提醒設定</h2>
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="label" htmlFor="warn-days">「即將到期」的天數</label>
              <div className="flex items-center gap-2">
                <span className="text-sm text-stone-600">剩</span>
                <NumberInput value={days} onChange={setDays} className="w-24 text-center" min={1} step="1" ariaLabel="即將到期天數" />
                <span className="text-sm text-stone-600">天內（1–30）</span>
              </div>
            </div>
            <button className="btn-primary" disabled={days === null || days === s.settings.expiryWarningDays} onClick={saveDays}>儲存</button>
          </div>
          <p className="text-xs text-stone-500">首頁和保存期限頁的「即將到期」會依這個天數計算，目前是 {s.settings.expiryWarningDays} 天。</p>
        </section>

        <section className="card space-y-3">
          <h2 className="font-bold">匯出備份</h2>
          <p className="text-sm text-stone-600">下載一個 .json 檔，包含所有資料與圖片。</p>
          <p className={`text-sm ${lastExport ? "text-stone-500" : "font-semibold text-orange-700"}`}>上次匯出：{fmt(lastExport)}</p>
          <button className="btn-primary w-full" onClick={exportData} disabled={busy}>{busy ? "準備中…" : "💾 匯出備份檔"}</button>
        </section>

        <section className="card space-y-3">
          <h2 className="font-bold">從備份還原</h2>
          <p className="text-sm text-stone-600">選擇之前匯出的 .json 檔。<b>目前的資料會被備份內容取代。</b></p>
          <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => onPickFile(e.target.files?.[0])} aria-label="選擇備份檔" />
          <button className="btn-secondary w-full" onClick={() => fileRef.current?.click()}>📂 選擇備份檔</button>
          {pendingImport && (
            <div className="rounded-xl bg-amber-50 p-3 text-sm">
              <p className="mb-2">
                備份內容：食譜 {pendingImport.recipes.length} 道、食材 {pendingImport.ingredients.length} 種
                {pendingImport.images ? `、圖片 ${Object.keys(pendingImport.images).length} 張` : ""}，存檔時間 {fmt(pendingImport.savedAt)}。
                確定要用它取代目前的資料嗎？
              </p>
              <div className="flex gap-2">
                <button className="btn-secondary btn-sm flex-1" onClick={() => setPendingImport(null)}>取消</button>
                <button className="btn-danger btn-sm flex-1" onClick={confirmImport}>取代並還原</button>
              </div>
            </div>
          )}
          <ErrorText>{error}</ErrorText>
        </section>

        {empty && (
          <section className="card space-y-3">
            <h2 className="font-bold">示範資料</h2>
            <p className="text-sm text-stone-600">加入幾種食材和一道「日式咖哩」，方便先試用看看。</p>
            <button className="btn-secondary w-full" onClick={loadDemo}>載入示範資料</button>
          </section>
        )}

        <section className="card space-y-3">
          <h2 className="font-bold text-red-700">清除所有資料</h2>
          <p className="text-sm text-stone-600">刪除這個瀏覽器裡的所有資料，回到剛安裝的狀態。</p>
          <button className="btn-secondary w-full text-red-600" onClick={clearAll}>清除所有資料</button>
        </section>
      </div>
    </>
  );
}
