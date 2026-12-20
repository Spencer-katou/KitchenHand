/** 四捨五入到小數第 3 位（資料庫精度），避免浮點誤差累積 */
export function round3(n: number): number {
  return Math.round((n + Number.EPSILON) * 1000) / 1000;
}

/** 顯示用：最多到小數第 2 位，去掉多餘的 0（1.50 → 1.5） */
export function formatQty(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  const r = Math.round((n + Number.EPSILON) * 100) / 100;
  return String(r);
}

export const EPS = 1e-9;
