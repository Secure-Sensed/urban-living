// Browser-only IndexedDB storage for an operator's signing private key.
// Deliberately lives in the app, not packages/core -- IndexedDB is a
// browser storage concern, not business logic, and packages/core stays
// framework/platform-agnostic (see the architecture plan §1).
const DB_NAME = "urban-living-signing-keys";
const STORE = "keys";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getStoredPrivateKey(operatorId: string): Promise<CryptoKey | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).get(operatorId);
    req.onsuccess = () => resolve((req.result as CryptoKey | undefined) ?? null);
    req.onerror = () => reject(req.error);
  });
}

export async function storePrivateKey(operatorId: string, key: CryptoKey): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(key, operatorId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
