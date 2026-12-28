/**
 * Maliit na IndexedDB wrapper — walang dependency, at walang ingay kapag
 * walang `indexedDB` (SSR, vitest sa node, private mode na naka-block).
 *
 * Isang database bawat user (`skinsight-ai:<userId>`): kapag na-log out ang
 * isa, hindi niya mababasa ang sa iba, at isang `deleteDatabase` lang ang
 * paglilinis.
 */

const DB_PREFIX = "skinsight-ai";
const DB_VERSION = 1;

export type LocalStore = "conversations" | "messages" | "documents" | "meta";

const connections = new Map<string, Promise<IDBDatabase>>();

export function localDbAvailable(): boolean {
  return typeof indexedDB !== "undefined";
}

function open(owner: string): Promise<IDBDatabase> {
  const existing = connections.get(owner);
  if (existing) return existing;

  const opening = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(`${DB_PREFIX}:${owner}`, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("conversations")) {
        db.createObjectStore("conversations", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("messages")) {
        db.createObjectStore("messages", { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains("documents")) {
        db.createObjectStore("documents", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("meta")) {
        db.createObjectStore("meta", { keyPath: "key" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("indexedDB open failed"));
  });

  connections.set(owner, opening);
  // Huwag itago ang bigong koneksyon — subukan ulit sa susunod na tawag.
  opening.catch(() => connections.delete(owner));
  return opening;
}

export async function putRows<T>(owner: string, store: LocalStore, rows: T[]): Promise<void> {
  if (!localDbAvailable() || rows.length === 0) return;
  const db = await open(owner);
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([store], "readwrite");
    const target = tx.objectStore(store);
    for (const row of rows) target.put(row);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("indexedDB write failed"));
    tx.onabort = () => reject(tx.error ?? new Error("indexedDB write aborted"));
  });
}

export async function readRows<T>(owner: string, store: LocalStore): Promise<T[]> {
  if (!localDbAvailable()) return [];
  const db = await open(owner);
  return new Promise<T[]>((resolve, reject) => {
    const tx = db.transaction([store], "readonly");
    const request = tx.objectStore(store).getAll();
    request.onsuccess = () => resolve(request.result as T[]);
    request.onerror = () => reject(request.error ?? new Error("indexedDB read failed"));
  });
}

export async function deleteRows(
  owner: string,
  store: LocalStore,
  keys: IDBValidKey[],
): Promise<void> {
  if (!localDbAvailable() || keys.length === 0) return;
  const db = await open(owner);
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([store], "readwrite");
    const target = tx.objectStore(store);
    for (const key of keys) target.delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("indexedDB delete failed"));
  });
}

/** Tinatanggal ang lahat ng database ng app — gamit ito sa sign out. */
export async function dropAllDatabases(): Promise<void> {
  if (!localDbAvailable()) return;
  for (const db of connections.values()) {
    db.then((open) => open.close()).catch(() => {});
  }
  connections.clear();

  const listed = await indexedDB.databases?.();
  if (!listed) return;

  await Promise.all(
    listed
      .filter((entry) => entry.name?.startsWith(`${DB_PREFIX}:`))
      .map(
        (entry) =>
          new Promise<void>((resolve) => {
            const request = indexedDB.deleteDatabase(entry.name as string);
            request.onsuccess = () => resolve();
            request.onerror = () => resolve();
            request.onblocked = () => resolve();
          }),
      ),
  );
}
