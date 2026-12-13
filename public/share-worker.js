// Receive OS shares locally. No page caching, network proxying or automatic upload.
const DB = "ppp-share-drafts";
const TTL = 15 * 60 * 1000;
const MAX = 250 * 1024 * 1024;
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore("drafts");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function store(id, draft) {
  const db = await openDb();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction("drafts", "readwrite");
      const s = tx.objectStore("drafts");
      // Keep at most one outstanding share per browser profile.
      s.clear();
      s.put(draft, id);
      tx.oncomplete = resolve;
      tx.onabort = tx.onerror = () => reject(tx.error);
    });
  } finally { db.close(); }
}
function sharedUrl(form) {
  for (const key of ["url", "text"]) {
    const value = form.get(key);
    if (typeof value !== "string" || value.length > 4000) continue;
    const match = value.match(/https:\/\/[^\s<>]+/i);
    if (!match) continue;
    try {
      const url = new URL(match[0]);
      if (url.protocol === "https:" && !url.username && !url.password) return url.href;
    } catch {}
  }
  return null;
}
async function receive(request) {
  const destination = new URL("/upload", self.location.origin);
  try {
    const form = await request.formData();
    const files = form.getAll("file").filter(value => value instanceof File && value.size > 0);
    if (files.length > 1) throw new Error("One file per request");
    const file = files[0] || null;
    const url = sharedUrl(form);
    if (file && (file.size > MAX || !/\.(stl|3mf|obj)$/i.test(file.name))) throw new Error("Unsupported file");
    if (!file && !url) throw new Error("Empty share");
    const id = crypto.randomUUID();
    await store(id, { file, url, expires: Date.now() + TTL });
    destination.searchParams.set("shared", id);
  } catch {
    destination.searchParams.set("shared", "unavailable");
  }
  return Response.redirect(destination.href, 303);
}
self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (event.request.method === "POST" && event.request.mode === "navigate" &&
      url.origin === self.location.origin && url.pathname === "/api/share") {
    event.respondWith(receive(event.request));
  }
});
