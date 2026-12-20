"use client";

import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { getState, initStore, isPersistent, subscribe } from "./store";
import type { State } from "./types";

/** 讀取目前資料；資料變動時畫面自動更新 */
export function useStore(): State | null {
  return useSyncExternalStore(subscribe, getState, () => null);
}

/** 載入資料前顯示讀取中 */
export function StoreGate({ children }: { children: ReactNode }) {
  const s = useStore();
  useEffect(() => {
    void initStore();
  }, []);
  if (!s) return <div className="py-24 text-center text-stone-500">讀取資料中…</div>;
  return (
    <>
      {!isPersistent() && (
        <div className="mb-3 mt-3 rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-800">
          ⚠️ 這個瀏覽器目前無法保存資料（可能是無痕模式），關閉分頁後資料會消失。
        </div>
      )}
      {children}
    </>
  );
}
