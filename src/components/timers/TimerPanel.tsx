"use client";

import { useEffect, useRef, useState } from "react";
import { formatClock, remainingOf, type Timer } from "@/lib/timers";
import { Modal } from "../ui";
import { useTimers } from "./TimerProvider";

/** 固定在底部導覽列上方的計時器面板，切換頁面也會保留 */
export function TimerPanel() {
  const { timers, now } = useTimers();
  const [collapsed, setCollapsed] = useState(false);
  const [editing, setEditing] = useState<Timer | null>(null);
  const ref = useRef<HTMLElement>(null);
  const isDesktop = useIsDesktop();
  const visible = timers.length > 0;

  // 讓頁面內容留出計時器面板的高度，避免被遮住
  useEffect(() => {
    const root = document.documentElement;
    if (!visible || !ref.current) {
      root.style.setProperty("--timer-h", "0px");
      root.removeAttribute("data-timers");
      return;
    }
    root.setAttribute("data-timers", "");
    const el = ref.current;
    const ro = new ResizeObserver(() => root.style.setProperty("--timer-h", `${el.offsetHeight}px`));
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.style.setProperty("--timer-h", "0px");
      root.removeAttribute("data-timers");
    };
  }, [visible]);

  if (!visible) return null;
  const ringing = timers.some((t) => t.state === "ringing");

  return (
    <>
      <section
        ref={ref}
        aria-label="計時器"
        className={`fixed inset-x-0 bottom-[calc(57px+env(safe-area-inset-bottom))] z-30 border-t bg-white/97 shadow-[0_-4px_16px_rgba(0,0,0,0.08)] backdrop-blur lg:inset-x-auto lg:bottom-0 lg:right-0 lg:top-0 lg:w-80 lg:border-l lg:border-t-0 lg:shadow-none ${
          ringing ? "border-red-400" : "border-stone-200"
        }`}
      >
        <div className="mx-auto max-w-2xl px-3 py-2 lg:flex lg:h-full lg:flex-col lg:px-4 lg:py-5">
          <button className="mb-1 flex w-full items-center justify-between text-xs font-semibold text-stone-500 lg:pointer-events-none lg:mb-3 lg:text-sm" onClick={() => setCollapsed((c) => !c)}>
            <span>⏱ 計時器（{timers.length}）</span>
            <span className="lg:hidden">{collapsed ? "展開 ▲" : "收合 ▼"}</span>
          </button>
          {(!collapsed || isDesktop) && (
            <ul className="flex max-h-[38dvh] flex-col gap-1.5 overflow-y-auto lg:max-h-none lg:flex-1 lg:gap-2">
              {timers.map((t) => (
                <TimerRow key={t.id} t={t} now={now} onEdit={() => setEditing(t)} />
              ))}
            </ul>
          )}
          {collapsed && !isDesktop && (
            <div className="flex gap-3 overflow-x-auto pb-1 text-sm">
              {timers.map((t) => (
                <span key={t.id} className={`whitespace-nowrap font-mono ${t.state === "ringing" ? "font-bold text-red-600" : ""}`}>
                  {t.label} {formatClock(remainingOf(t, now))}
                </span>
              ))}
            </div>
          )}
        </div>
      </section>
      {editing && <EditTimeDialog timer={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

/** 寬度 ≥ 1024px（電腦版） */
function useIsDesktop() {
  const [v, setV] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const on = () => setV(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return v;
}

function TimerRow({ t, now, onEdit }: { t: Timer; now: number; onEdit: () => void }) {
  const api = useTimers();
  const rem = remainingOf(t, now);
  const progress = t.durationMs ? 1 - rem / t.durationMs : 1;

  if (t.state === "ringing") {
    return (
      <li className="animate-ring flex items-center gap-2 rounded-xl bg-red-600 px-3 py-2.5 text-white">
        <span className="text-xl" aria-hidden>⏰</span>
        <div className="min-w-0 flex-1">
          <div className="truncate font-bold">{t.label} 時間到！</div>
          {t.recipeName && <div className="truncate text-xs opacity-90">{t.recipeName}</div>}
        </div>
        <button className="btn btn-sm bg-white text-red-700" onClick={() => api.acknowledge(t.id)}>
          知道了
        </button>
      </li>
    );
  }

  const label = (
    <div className="min-w-0 flex-1 lg:basis-full">
      <div className="truncate text-sm font-semibold">
        {t.label}
        {t.temperature !== null && <span className="ml-1 text-xs font-normal text-orange-600">{t.temperature}°C</span>}
      </div>
      {t.recipeName && <div className="truncate text-xs text-stone-500">{t.recipeName}</div>}
    </div>
  );

  return (
    <li className={`relative overflow-hidden rounded-xl border px-3 py-1.5 ${t.state === "done" ? "border-stone-200 bg-stone-50 text-stone-400" : "border-stone-200 bg-white"}`}>
      {t.state === "running" && <div className="absolute inset-y-0 left-0 bg-brand-50" style={{ width: `${progress * 100}%` }} aria-hidden />}
      <div className="relative flex items-center gap-2 lg:flex-wrap lg:gap-y-1">
        {label}
        <button onClick={onEdit} disabled={t.state === "done"} className="font-mono text-xl font-bold tabular-nums hover:text-brand-700 disabled:opacity-60 lg:flex-1 lg:text-left lg:text-2xl" aria-label="修改時間" title="點一下修改時間">
          {t.state === "done" ? "完成" : formatClock(rem)}
        </button>
        <div className="flex">
          {t.state === "running" && (
            <IconBtn label="暫停" onClick={() => api.pause(t.id)}>⏸</IconBtn>
          )}
          {(t.state === "idle" || t.state === "paused") && (
            <IconBtn label={t.state === "idle" ? "啟動" : "繼續"} onClick={() => api.start(t.id)}>▶</IconBtn>
          )}
          {t.state !== "done" && <IconBtn label="重設" onClick={() => api.reset(t.id)}>↺</IconBtn>}
          {t.state !== "done" && <IconBtn label="提前結束" onClick={() => api.finish(t.id)}>■</IconBtn>}
          {t.state === "done" && <IconBtn label="重新開始" onClick={() => api.reset(t.id)}>↺</IconBtn>}
          {(t.state === "done" || t.state === "idle") && <IconBtn label="移除" onClick={() => api.remove(t.id)}>✕</IconBtn>}
        </div>
      </div>
    </li>
  );
}

function IconBtn({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button aria-label={label} title={label} onClick={onClick} className="flex h-10 w-10 items-center justify-center rounded-lg text-lg text-stone-700 hover:bg-stone-100 active:bg-stone-200">
      {children}
    </button>
  );
}

function EditTimeDialog({ timer, onClose }: { timer: Timer; onClose: () => void }) {
  const api = useTimers();
  const rem = Math.ceil(remainingOf(timer, Date.now()) / 1000);
  const [min, setMin] = useState(Math.floor(rem / 60));
  const [sec, setSec] = useState(rem % 60);
  const total = min * 60 + sec;
  return (
    <Modal
      open
      onClose={onClose}
      title={`修改「${timer.label}」的時間`}
      footer={
        <>
          <button className="btn-secondary flex-1" onClick={onClose}>取消</button>
          <button
            className="btn-primary flex-1"
            disabled={total <= 0}
            onClick={() => {
              api.setRemaining(timer.id, total);
              onClose();
            }}
          >
            確定
          </button>
        </>
      }
    >
      <p className="mb-3 text-sm text-stone-500">只會修改這次的倒數，不會改到食譜的設定。</p>
      <div className="flex items-center gap-2">
        <input type="number" inputMode="numeric" min={0} className="input text-center text-2xl" value={min} onChange={(e) => setMin(Math.max(0, Number(e.target.value) || 0))} aria-label="分鐘" />
        <span>分</span>
        <input type="number" inputMode="numeric" min={0} max={59} className="input text-center text-2xl" value={sec} onChange={(e) => setSec(Math.min(59, Math.max(0, Number(e.target.value) || 0)))} aria-label="秒" />
        <span>秒</span>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {[1, 5, 10].map((m) => (
          <button key={m} className="btn-secondary btn-sm" onClick={() => setMin((x) => x + m)}>
            ＋{m} 分
          </button>
        ))}
      </div>
    </Modal>
  );
}
