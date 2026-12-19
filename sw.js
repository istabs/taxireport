// Guarda uma versão completa da aplicação e serve-a sempre a partir da cópia local.
// Uma versão nova é descarregada à parte, verificada ficheiro a ficheiro, e só entra quando o
// utilizador aceita ou quando volta a abrir a aplicação. Nunca se misturam versões.
// As duas linhas seguintes são preenchidas por ferramentas/construir.js.
const VERSAO = 'dev';
const FICHEIROS = {}; // caminho -> SHA-256

const PREFIXO = 'taxi-report-';
const CACHE = PREFIXO + VERSAO;
const url = (f) => new URL(f, self.registration.scope).href;

async function descarregar(ficheiro) {
  const r = await fetch(url(ficheiro), { cache: 'no-store' });
  if (!r.ok) throw new Error(`${ficheiro}: ${r.status}`);
  const resumo = new Uint8Array(await crypto.subtle.digest('SHA-256', await r.clone().arrayBuffer()));
  const hex = [...resumo].map((b) => b.toString(16).padStart(2, '0')).join('');
  // Publicação a meio: falha a instalação, e o browser volta a tentar mais tarde.
  if (hex !== FICHEIROS[ficheiro]) throw new Error(`${ficheiro}: não pertence à versão ${VERSAO}`);
  return r;
}

self.addEventListener('install', (e) => e.waitUntil((async () => {
  const lista = Object.keys(FICHEIROS);
  const respostas = await Promise.all(lista.map(descarregar));
  const cache = await caches.open(CACHE);
  await Promise.all(lista.map((f, i) => cache.put(url(f), respostas[i])));
})()));

self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith(PREFIXO) && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener('message', (e) => { if (e.data === 'ativar') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  const ficheiro = new URL(e.request.url).pathname.slice(new URL(self.registration.scope).pathname.length) || 'index.html';
  if (!Object.hasOwn(FICHEIROS, ficheiro)) return;
  e.respondWith((async () => {
    const guardado = await (await caches.open(CACHE)).match(url(ficheiro));
    if (guardado) return guardado;
    // A cópia local foi apagada pelo browser: repõe-na, se a rede ainda tiver esta versão.
    try {
      const r = await descarregar(ficheiro);
      await (await caches.open(CACHE)).put(url(ficheiro), r.clone());
      return r;
    } catch { return fetch(e.request); }
  })());
});
