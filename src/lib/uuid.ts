/**
 * 產生 UUID v4。
 *
 * crypto.randomUUID() 只能在 HTTPS 或 localhost 使用；
 * 手機用 http://192.168.x.x:3000 連到電腦時會無法使用，
 * 所以改用到處都能用的 crypto.getRandomValues() 自行組成。
 */
export function uuid(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === "function" && globalThis.isSecureContext !== false) {
    return c.randomUUID();
  }
  const b = new Uint8Array(16);
  c.getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40; // version 4
  b[8] = (b[8] & 0x3f) | 0x80; // variant
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
