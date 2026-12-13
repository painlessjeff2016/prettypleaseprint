type SharedDraft = { file: File | null; url: string | null; expires: number };

/** One-use browser-local handoff. Called only by the authenticated upload page. */
export async function takeSharedDraft(id: string): Promise<SharedDraft | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("ppp-share-drafts", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("drafts");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  try {
    return await new Promise<SharedDraft | null>((resolve, reject) => {
      const tx = db.transaction("drafts", "readwrite");
      const store = tx.objectStore("drafts");
      const req = store.get(id);
      let draft: SharedDraft | null = null;
      req.onsuccess = () => {
        const value = req.result as SharedDraft | undefined;
        if (value && value.expires > Date.now()) draft = value;
        if (value) store.delete(id);
      };
      tx.oncomplete = () => resolve(draft);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}
