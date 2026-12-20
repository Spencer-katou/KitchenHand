"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as T from "@/lib/timers";

const STORAGE_KEY = "kitchen.timers.v1";

type Ctx = {
  timers: T.Timer[];
  now: number;
  add: (spec: T.TimerSpec, autoStart?: boolean) => void;
  start: (id: string) => void;
  pause: (id: string) => void;
  reset: (id: string) => void;
  finish: (id: string) => void;
  setRemaining: (id: string, seconds: number) => void;
  acknowledge: (id: string) => void;
  remove: (id: string) => void;
};

const TimerCtx = createContext<Ctx | null>(null);

export function useTimers() {
  const c = useContext(TimerCtx);
  if (!c) throw new Error("useTimers 必須在 TimerProvider 內使用");
  return c;
}

/** 用 Web Audio 產生提示音，不需要音檔 */
function beep(ctx: AudioContext) {
  const now = ctx.currentTime;
  for (const offset of [0, 0.25, 0.5]) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "square";
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.0001, now + offset);
    gain.gain.exponentialRampToValueAtTime(0.25, now + offset + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.18);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now + offset);
    osc.stop(now + offset + 0.2);
  }
}

export function TimerProvider({ children }: { children: ReactNode }) {
  const [timers, setTimers] = useState<T.Timer[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const loaded = useRef(false);
  const audio = useRef<AudioContext | null>(null);
  const wakeLock = useRef<{ release: () => Promise<void> } | null>(null);

  // 重新整理後恢復計時器
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) setTimers(JSON.parse(raw));
    } catch {
      /* 瀏覽器不支援或資料損毀時忽略 */
    }
    loaded.current = true;
  }, []);

  useEffect(() => {
    if (!loaded.current) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(timers));
    } catch {
      /* 忽略 */
    }
  }, [timers]);

  const anyRunning = timers.some((t) => t.state === "running");
  const anyRinging = timers.some((t) => t.state === "ringing");

  // 每 250ms 更新畫面並檢查是否時間到
  useEffect(() => {
    if (!anyRunning) return;
    const iv = setInterval(() => {
      const n = Date.now();
      setNow(n);
      setTimers((prev) => {
        const r = T.tick(prev, n);
        if (r.newlyRinging.length && "vibrate" in navigator) navigator.vibrate?.([400, 200, 400, 200, 400]);
        return r.timers;
      });
    }, 250);
    return () => clearInterval(iv);
  }, [anyRunning]);

  // 響鈴：持續提示音＋分頁標題閃爍，直到按「知道了」
  useEffect(() => {
    if (!anyRinging) return;
    const ringing = timers.filter((t) => t.state === "ringing");
    const originalTitle = document.title;
    let flip = false;
    const iv = setInterval(() => {
      if (audio.current) beep(audio.current);
      flip = !flip;
      document.title = flip ? `⏰ ${ringing.map((t) => t.label).join("、")} 時間到！` : originalTitle;
    }, 1000);
    if (audio.current) beep(audio.current);
    return () => {
      clearInterval(iv);
      document.title = originalTitle;
    };
  }, [anyRinging, timers]);

  // 有計時器執行時保持螢幕開啟
  useEffect(() => {
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } };
    if (!nav.wakeLock) return;
    let cancelled = false;
    const acquire = async () => {
      try {
        const lock = await nav.wakeLock!.request("screen");
        if (cancelled) await lock.release();
        else wakeLock.current = lock;
      } catch {
        /* 使用者或瀏覽器拒絕時忽略 */
      }
    };
    if (anyRunning || anyRinging) {
      acquire();
      const onVis = () => document.visibilityState === "visible" && acquire();
      document.addEventListener("visibilitychange", onVis);
      return () => {
        cancelled = true;
        document.removeEventListener("visibilitychange", onVis);
        wakeLock.current?.release().catch(() => {});
        wakeLock.current = null;
      };
    }
  }, [anyRunning, anyRinging]);

  /** 瀏覽器規定聲音必須由使用者操作啟動，所以在按下計時器按鈕時準備好 */
  const unlockAudio = useCallback(() => {
    try {
      if (!audio.current) {
        const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        audio.current = new AC();
      }
      if (audio.current.state === "suspended") void audio.current.resume();
    } catch {
      /* 不支援時只有畫面提醒 */
    }
  }, []);

  const update = useCallback((id: string, fn: (t: T.Timer, n: number) => T.Timer) => {
    unlockAudio();
    const n = Date.now();
    setNow(n);
    setTimers((prev) => prev.map((t) => (t.id === id ? fn(t, n) : t)));
  }, [unlockAudio]);

  const value = useMemo<Ctx>(
    () => ({
      timers,
      now,
      add: (spec, autoStart = true) => {
        unlockAudio();
        const n = Date.now();
        setNow(n);
        setTimers((prev) => {
          const existing = spec.sourceKey ? prev.find((t) => t.sourceKey === spec.sourceKey && t.state !== "done") : undefined;
          if (existing) {
            return prev.map((t) => (t.id === existing.id && autoStart && t.state !== "running" ? T.start(t, n) : t));
          }
          const t = T.createTimer(spec, `${n}-${Math.random().toString(36).slice(2, 7)}`);
          return [...prev.filter((x) => !(spec.sourceKey && x.sourceKey === spec.sourceKey)), autoStart ? T.start(t, n) : t];
        });
      },
      start: (id) => update(id, (t, n) => T.start(t, n)),
      pause: (id) => update(id, (t, n) => T.pause(t, n)),
      reset: (id) => update(id, (t) => T.reset(t)),
      finish: (id) => update(id, (t) => T.finish(t)),
      setRemaining: (id, s) => update(id, (t, n) => T.setRemaining(t, s, n)),
      acknowledge: (id) => update(id, (t) => T.acknowledge(t)),
      remove: (id) => setTimers((prev) => prev.filter((t) => t.id !== id)),
    }),
    [timers, now, update, unlockAudio],
  );

  return <TimerCtx.Provider value={value}>{children}</TimerCtx.Provider>;
}
