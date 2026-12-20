/** 瀏覽器版：預設使用這台裝置的時區（可用 NEXT_PUBLIC_TIMEZONE 指定） */
export const APP_TIMEZONE: string | undefined = process.env.NEXT_PUBLIC_TIMEZONE || undefined;

/** 依時區取得今天的日期字串 YYYY-MM-DD */
export function today(timeZone: string | undefined = APP_TIMEZONE): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** b − a 的天數差 */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

export function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return "—";
  const [y, m, d] = dateStr.split("-");
  return `${y}/${m}/${d}`;
}

/** 「過期 2 天」「今天到期」「剩 3 天」 */
export function expiryLabel(expiry: string, todayStr: string): string {
  const diff = daysBetween(todayStr, expiry);
  if (diff < 0) return `過期 ${-diff} 天`;
  if (diff === 0) return "今天到期";
  return `剩 ${diff} 天`;
}

export function isValidDate(s: unknown): s is string {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
}
