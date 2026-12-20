/**
 * 多計時器的純邏輯（不依賴 React，方便測試）。
 *
 * - 每個計時器獨立運作。
 * - 剩餘時間由「結束時間點 endAt」計算，不靠每秒減 1，
 *   手機鎖螢幕或分頁在背景時回來仍然準確。
 * - 執行中修改的時間只影響這次計時，不會寫回食譜。
 */
export type TimerState = "idle" | "running" | "paused" | "ringing" | "done";

export type Timer = {
  id: string;
  /** 來源（例如 step_timer 的 id），避免同一個計時器重複加入 */
  sourceKey: string | null;
  label: string;
  temperature: number | null;
  recipeName: string | null;
  /** 食譜設定的原始時間（重設時恢復） */
  defaultMs: number;
  /** 本次設定的總時間 */
  durationMs: number;
  state: TimerState;
  /** running 時的結束時間點 */
  endAt: number | null;
  /** paused / idle 時的剩餘時間 */
  remainingMs: number;
};

export type TimerSpec = {
  sourceKey?: string | null;
  label: string;
  temperature?: number | null;
  recipeName?: string | null;
  durationSeconds: number;
};

export function createTimer(spec: TimerSpec, id: string): Timer {
  const ms = Math.max(1, Math.round(spec.durationSeconds)) * 1000;
  return {
    id,
    sourceKey: spec.sourceKey ?? null,
    label: spec.label,
    temperature: spec.temperature ?? null,
    recipeName: spec.recipeName ?? null,
    defaultMs: ms,
    durationMs: ms,
    state: "idle",
    endAt: null,
    remainingMs: ms,
  };
}

export function remainingOf(t: Timer, now: number): number {
  if (t.state === "running" && t.endAt !== null) return Math.max(0, t.endAt - now);
  if (t.state === "ringing" || t.state === "done") return 0;
  return t.remainingMs;
}

export function start(t: Timer, now: number): Timer {
  if (t.state === "running" || t.state === "ringing") return t;
  const remaining = t.state === "done" ? t.durationMs : t.remainingMs;
  return { ...t, state: "running", endAt: now + remaining, remainingMs: remaining };
}

export function pause(t: Timer, now: number): Timer {
  if (t.state !== "running") return t;
  return { ...t, state: "paused", remainingMs: remainingOf(t, now), endAt: null };
}

export const resume = start;

/** 重設為食譜設定的原始時間 */
export function reset(t: Timer): Timer {
  return { ...t, state: "idle", durationMs: t.defaultMs, remainingMs: t.defaultMs, endAt: null };
}

/** 提前結束 */
export function finish(t: Timer): Timer {
  return { ...t, state: "done", endAt: null, remainingMs: 0 };
}

/** 修改倒數時間（只影響本次） */
export function setRemaining(t: Timer, seconds: number, now: number): Timer {
  const ms = Math.max(1, Math.round(seconds)) * 1000;
  if (t.state === "running") return { ...t, endAt: now + ms, remainingMs: ms, durationMs: Math.max(t.durationMs, ms) };
  return { ...t, state: t.state === "paused" ? "paused" : "idle", remainingMs: ms, durationMs: ms, endAt: null };
}

/** 時間到的計時器轉為響鈴 */
export function tick(timers: Timer[], now: number): { timers: Timer[]; newlyRinging: Timer[] } {
  const newlyRinging: Timer[] = [];
  const next = timers.map((t) => {
    if (t.state === "running" && t.endAt !== null && t.endAt <= now) {
      const r: Timer = { ...t, state: "ringing", endAt: null, remainingMs: 0 };
      newlyRinging.push(r);
      return r;
    }
    return t;
  });
  return { timers: newlyRinging.length ? next : timers, newlyRinging };
}

export function acknowledge(t: Timer): Timer {
  return t.state === "ringing" ? { ...t, state: "done" } : t;
}

export function formatClock(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return [h ? `${h} 小時` : "", m ? `${m} 分` : "", s ? `${s} 秒` : ""].filter(Boolean).join(" ") || "0 秒";
}
