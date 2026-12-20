import { describe, expect, it } from "vitest";
import * as T from "@/lib/timers";

const make = (sec = 60) => T.createTimer({ label: "燉煮", durationSeconds: sec }, "t1");

describe("計時器", () => {
  it("用結束時間點計算剩餘時間（背景暫停也準確）", () => {
    const t = T.start(make(60), 1_000);
    expect(T.remainingOf(t, 31_000)).toBe(30_000);
    expect(T.remainingOf(t, 999_999)).toBe(0);
  });

  it("暫停、繼續", () => {
    let t = T.start(make(60), 0);
    t = T.pause(t, 20_000);
    expect(t.state).toBe("paused");
    expect(T.remainingOf(t, 100_000)).toBe(40_000); // 暫停時不會減少
    t = T.resume(t, 100_000);
    expect(T.remainingOf(t, 110_000)).toBe(30_000);
  });

  it("修改時間只影響本次，重設回到食譜原始時間", () => {
    let t = T.start(make(600), 0);
    t = T.setRemaining(t, 120, 5_000);
    expect(T.remainingOf(t, 5_000)).toBe(120_000);
    expect(t.defaultMs).toBe(600_000);
    t = T.reset(t);
    expect(t.state).toBe("idle");
    expect(t.remainingMs).toBe(600_000);
  });

  it("時間到時轉為響鈴，確認後完成", () => {
    const a = T.start(make(10), 0);
    const b = T.start({ ...make(30), id: "t2" }, 0);
    const r = T.tick([a, b], 10_000);
    expect(r.newlyRinging.map((x) => x.id)).toEqual(["t1"]);
    expect(r.timers[1].state).toBe("running"); // 互不影響
    expect(T.acknowledge(r.timers[0]).state).toBe("done");
  });

  it("提前結束", () => {
    const t = T.finish(T.start(make(60), 0));
    expect(t.state).toBe("done");
    expect(T.remainingOf(t, 0)).toBe(0);
  });

  it("時間格式", () => {
    expect(T.formatClock(65_000)).toBe("01:05");
    expect(T.formatClock(3_725_000)).toBe("1:02:05");
    expect(T.formatClock(400)).toBe("00:01");
  });
});
