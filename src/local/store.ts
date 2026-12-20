/**
 * 瀏覽器資料儲存
 *
 * - 整份資料存在 IndexedDB（容量比 localStorage 大很多），啟動時載入記憶體。
 * - 每次修改：取最新資料 → 在副本上執行 → 成功才存檔並通知畫面更新；失敗就捨棄副本。
 * - 修改依序排隊執行，不會互相覆蓋。
 * - 同時開多個分頁時，用 BroadcastChannel 通知其他分頁重新載入。
 */
import { initialState, isState, type State } from "./types";

const DB_NAME = "kitchen-manager";
const STORE_NAME = "kv";
const KEY = "state";

let state: State | null = null;
let storageOk = true;
let queue: Promise<unknown> = Promise.resolve();
let channel: BroadcastChannel | null = null;
const listeners = new Set<() => void>();

/**
 * 資料庫版本：
 *   1 → 主要資料（kv）
 *   2 → 新增圖片區（images）。舊版使用者打開時會自動升級，原本的資料不受影響。
 */
const DB_VERSION = 2;
let dbPromise: Promise<IDBDatabase> | null = null;

export function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
      if (!db.objectStoreNames.contains("images")) db.createObjectStore("images");
    };
    req.onsuccess = () => {
      const db = req.result;
      // 其他分頁要升級時，關閉這個連線讓它升級
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
  });
  return dbPromise;
}

async function idbGet(): Promise<State | null> {
  if (!storageOk) return null;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(KEY);
    req.onsuccess = () => resolve((req.result as State | undefined) ?? null);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut(value: State): Promise<void> {
  if (!storageOk) return;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(value, KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error("儲存失敗"));
  });
}

function emit() {
  for (const l of listeners) l();
}

let initPromise: Promise<void> | null = null;

/** 啟動時載入資料（只執行一次） */
export function initStore(): Promise<void> {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    try {
      const saved = await idbGet();
      if (saved && isState(saved)) {
        state = saved;
      } else {
        state = initialState();
        await idbPut(state);
      }
      // 請瀏覽器盡量不要在空間不足時自動清除這個網站的資料
      navigator.storage?.persist?.().catch(() => {});
    } catch {
      // 例如無痕模式不允許 IndexedDB：改為只存在記憶體，關掉分頁資料就會消失
      storageOk = false;
      state = initialState();
    }
    if (typeof BroadcastChannel !== "undefined") {
      channel = new BroadcastChannel(DB_NAME);
      channel.onmessage = async () => {
        const latest = await idbGet().catch(() => null);
        if (latest && isState(latest)) {
          state = latest;
          emit();
        }
      };
    }
    emit();
  })();
  return initPromise;
}

export function getState(): State | null {
  return state;
}

export function isPersistent() {
  return storageOk;
}

export function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/**
 * 修改資料。fn 在資料副本上執行：
 *   - 正常結束 → 存檔、更新畫面、通知其他分頁
 *   - 丟出錯誤 → 什麼都不改（等同資料庫交易回滾）
 */
export function mutate<T>(fn: (draft: State) => T): Promise<T> {
  const run = async () => {
    await initStore();
    const latest = (await idbGet().catch(() => null)) ?? state!;
    const draft = structuredClone(isState(latest) ? latest : state!);
    const result = fn(draft);
    draft.savedAt = new Date().toISOString();
    await idbPut(draft);
    state = draft;
    emit();
    channel?.postMessage("changed");
    return result;
  };
  const p = queue.then(run, run);
  queue = p.catch(() => {});
  return p;
}

/** 以整份資料取代（匯入備份、清除全部） */
export function replaceAll(next: State): Promise<void> {
  return mutate((draft) => {
    for (const k of Object.keys(draft) as (keyof State)[]) delete (draft as Partial<State>)[k];
    Object.assign(draft, structuredClone(next));
  });
}
