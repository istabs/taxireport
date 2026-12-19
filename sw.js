// Funciona offline: rede primeiro (no máximo 3 s), cópia local como reserva.
const CACHE = 'taxi-report-v1';
const BASE = ['index.html', 'gestor.html', 'manifest.webmanifest', 'gestor.webmanifest', 'css/app.css', 'assets/icon-192.png', 'vendor/smol-toml.js',
  'formularios/indice.toml', 'formularios/turno.v1.toml',
  ...['nucleo', 'relatorios', 'xlsx', 'armazenamento', 'repositorio', 'ui', 'especificacoes', 'exemplo', 'motorista', 'gestor'].map((f) => `js/${f}.js`)];

self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(BASE))); });
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('taxi-report-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const chave = url.pathname.endsWith('/') ? new URL('index.html', url).href : url.origin + url.pathname;
  const rede = fetch(e.request).then(async (r) => {
    if (r.ok) await (await caches.open(CACHE)).put(chave, r.clone());
    return r;
  });
  e.waitUntil(rede.catch(() => {}));
  e.respondWith((async () => {
    const guardado = await (await caches.open(CACHE)).match(chave);
    if (!guardado) return rede;
    const espera = new Promise((ok) => setTimeout(() => ok(guardado), 3000));
    return Promise.race([rede.catch(() => guardado), espera]);
  })());
});
