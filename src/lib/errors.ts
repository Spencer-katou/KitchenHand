export type AppErrorCode =
  | "NOT_FOUND"
  | "VALIDATION"
  | "INSUFFICIENT_STOCK"
  | "INVALID_STATE"
  | "DUPLICATE_NAME";

/** 可以直接顯示給使用者的錯誤 */
export class AppError extends Error {
  constructor(
    public code: AppErrorCode,
    message: string,
    public details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export type ActionResult<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; error: string; code?: AppErrorCode };

/** 把 server action 的例外轉成前端可顯示的結果 */
export async function runAction<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    const data = await fn();
    return { ok: true, data };
  } catch (e) {
    if (e instanceof AppError) return { ok: false, error: e.message, code: e.code };
    const pgCode = (e as { code?: string })?.code ?? (e as { cause?: { code?: string } })?.cause?.code;
    if (pgCode === "23505") return { ok: false, error: "名稱重複，請換一個名稱", code: "DUPLICATE_NAME" };
    if (pgCode === "23503") return { ok: false, error: "這筆資料正在被其他資料使用，無法執行", code: "INVALID_STATE" };
    console.error(e);
    return { ok: false, error: "系統發生錯誤，請稍後再試" };
  }
}
