import type { Art } from "@/lib/art";

export type Drawing = { id: string; owner: string; revision: string; updated: number; art: Art; thumbnail: string };

function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("game-tracker-studio", 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore("drawings", { keyPath: "id" });
      store.createIndex("owner", "owner");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function localDrawings(owner: string) {
  const db = await open();
  return new Promise<Drawing[]>((resolve, reject) => {
    const request = db.transaction("drawings").objectStore("drawings").index("owner").getAll(owner);
    request.onsuccess = () => resolve(request.result.sort((a, b) => b.updated - a.updated));
    request.onerror = () => reject(request.error);
    db.close();
  });
}

// Compare and mutate in the same transaction so a second tab cannot lose its newer copy.
async function change(row: Drawing, expected: string | undefined, remove: boolean) {
  const db = await open();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction("drawings", "readwrite");
    const store = tx.objectStore("drawings");
    const read = store.get(row.id);
    read.onsuccess = () => {
      const current: Drawing | undefined = read.result;
      if (current?.revision !== expected || (current && current.owner !== row.owner)) {
        tx.abort();
        return;
      }
      if (remove) store.delete(row.id);
      else store.put(row);
    };
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error("This drawing changed in another tab. Download a backup before reloading."));
    db.close();
  });
}

export const persist = (row: Drawing, previous?: string) => change(row, previous, false);

export async function confirmExport(row: Drawing, receipt: { id: number; savedToDrive: boolean }, remove: boolean) {
  if (!Number.isSafeInteger(receipt?.id) || receipt.id <= 0 || receipt.savedToDrive !== true) {
    throw new Error("Drive upload was not confirmed. Your local drawing is safe.");
  }
  if (remove) await change(row, row.revision, true);
}
