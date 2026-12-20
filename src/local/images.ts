/**
 * 料理與步驟圖片
 *
 * - 圖片壓縮後存在 IndexedDB 的獨立區（images），不放進主要資料，
 *   這樣每次修改資料時不用連圖片一起複製、存檔。
 * - 主要資料只記錄參照字串 "idb:<id>"。
 * - 沒被任何食譜用到、且超過 1 小時的圖片會被清掉（避免刪掉正在編輯、還沒儲存的圖片）。
 * - 匯出備份時，圖片會轉成文字一起放進備份檔。
 */
import { uuid } from "@/lib/uuid";
import { openDb } from "./store";
import type { State } from "./types";

const STORE = "images";
const PREFIX = "idb:";
const MAX_SIDE = 1280;
const ORPHAN_GRACE_MS = 60 * 60 * 1000;

type StoredImage = { blob: Blob; createdAt: number };

export const isImageRef = (ref: string | null | undefined): ref is string => !!ref && ref.startsWith(PREFIX);
const idOf = (ref: string) => ref.slice(PREFIX.length);

function tx<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return openDb().then(
    (db) =>
      new Promise<T | undefined>((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const req = fn(t.objectStore(STORE));
        let result: T | undefined;
        if (req) req.onsuccess = () => (result = req.result);
        t.oncomplete = () => resolve(result);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error ?? new Error("圖片儲存失敗"));
      }),
  );
}

/** 把使用者選的圖片縮到最長邊 1280px，轉成 JPEG */
export async function compressImage(file: Blob): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("無法讀取這張圖片，請改用 JPG 或 PNG 格式");
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close?.();
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("圖片轉換失敗"))), "image/jpeg", 0.82));
}

/** 壓縮並存入，回傳參照字串 */
export async function saveImage(file: Blob): Promise<string> {
  const blob = await compressImage(file);
  const id = uuid();
  await tx("readwrite", (s) => s.put({ blob, createdAt: Date.now() } satisfies StoredImage, id));
  return PREFIX + id;
}

const urlCache = new Map<string, string>();

/** 取得可以放在 <img src> 的網址 */
export async function getImageUrl(ref: string): Promise<string | null> {
  if (!isImageRef(ref)) return null;
  const cached = urlCache.get(ref);
  if (cached) return cached;
  const rec = (await tx<StoredImage>("readonly", (s) => s.get(idOf(ref)) as IDBRequest<StoredImage>)) ?? null;
  if (!rec) return null;
  const url = URL.createObjectURL(rec.blob);
  urlCache.set(ref, url);
  return url;
}

export function referencedImages(s: State): Set<string> {
  const refs = new Set<string>();
  for (const r of s.recipes) if (isImageRef(r.imageUrl)) refs.add(idOf(r.imageUrl));
  for (const st of s.recipeSteps) if (isImageRef(st.imageUrl)) refs.add(idOf(st.imageUrl));
  return refs;
}

/** 清除沒被用到的舊圖片 */
export async function cleanupImages(s: State, opts: { all?: boolean } = {}) {
  const keep = referencedImages(s);
  const now = Date.now();
  const entries = await allEntries();
  const remove = entries.filter(([id, rec]) => !keep.has(id) && (opts.all || now - rec.createdAt > ORPHAN_GRACE_MS)).map(([id]) => id);
  if (remove.length) await tx("readwrite", (st) => void remove.forEach((id) => st.delete(id)));
  return remove.length;
}

async function allEntries(): Promise<[string, StoredImage][]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const out: [string, StoredImage][] = [];
    const req = db.transaction(STORE, "readonly").objectStore(STORE).openCursor();
    req.onsuccess = () => {
      const c = req.result;
      if (!c) return resolve(out);
      out.push([String(c.key), c.value as StoredImage]);
      c.continue();
    };
    req.onerror = () => reject(req.error);
  });
}

const blobToDataUrl = (b: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });

/** 匯出：只匯出有被用到的圖片 */
export async function exportImages(s: State): Promise<Record<string, string>> {
  const keep = referencedImages(s);
  const out: Record<string, string> = {};
  for (const [id, rec] of await allEntries()) if (keep.has(id)) out[id] = await blobToDataUrl(rec.blob);
  return out;
}

/** 匯入：清掉現有圖片，寫入備份裡的圖片 */
export async function replaceImages(images: Record<string, string> | undefined) {
  const entries: [string, Blob][] = [];
  for (const [id, dataUrl] of Object.entries(images ?? {})) {
    if (typeof dataUrl !== "string" || !dataUrl.startsWith("data:image/")) continue;
    entries.push([id, await (await fetch(dataUrl)).blob()]);
  }
  for (const url of urlCache.values()) URL.revokeObjectURL(url);
  urlCache.clear();
  await tx("readwrite", (st) => {
    st.clear();
    for (const [id, blob] of entries) st.put({ blob, createdAt: Date.now() } satisfies StoredImage, id);
  });
  return entries.length;
}

export async function imageStats() {
  const entries = await allEntries();
  return { count: entries.length, bytes: entries.reduce((n, [, r]) => n + r.blob.size, 0) };
}
