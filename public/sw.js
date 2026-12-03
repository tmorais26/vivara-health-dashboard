// Service worker da app do utente.
// Regra: nunca guarda dados do utente. Só guarda os ficheiros da app
// (/assets/*, que têm o hash no nome e não mudam) e a última página /app-v2,
// para a app abrir sem rede e mostrar o aviso de "sem ligação".
// Pedidos a outros sites (Supabase, portal), funções do servidor e tudo o que
// não seja GET passam direto à rede, sem cache.
const CACHE = "vivara-shell-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/_serverFn") || url.pathname.startsWith("/api")) return;

  // Ficheiros da app: primeiro a cache (são imutáveis).
  if (url.pathname.startsWith("/assets/") || url.pathname.startsWith("/icons/")) {
    event.respondWith((async () => {
      const hit = await caches.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) (await caches.open(CACHE)).put(req, res.clone());
      return res;
    })());
    return;
  }

  // A página da app: primeiro a rede; sem rede, a última versão guardada.
  if (req.mode === "navigate" && url.pathname === "/app-v2") {
    event.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (res.ok) (await caches.open(CACHE)).put("/app-v2", res.clone());
        return res;
      } catch {
        return (await caches.match("/app-v2")) || Response.error();
      }
    })());
  }
});
