// Adaptadores de armazenamento (adaptado do WABS). Interface comum, assíncrona:
//   nome, soLeitura
//   listar(dir)        -> [{nome, dir: bool}]          ([] se não existe)
//   ler(caminho)       -> {texto, modificado} | null
//   escrever(caminho, texto|Blob) -> modificado        (cria as pastas)

const partes = (p) => p.split('/').filter(Boolean);
const naoExiste = (e) => e?.name === 'NotFoundError' || e?.name === 'TypeMismatchError';

export class Pasta {
  constructor(handle, nome = handle.name) { this.raiz = handle; this.nome = nome; this.soLeitura = false; }
  async #dir(caminho, criar = false) {
    let d = this.raiz;
    for (const p of caminho) d = await d.getDirectoryHandle(p, { create: criar });
    return d;
  }
  async listar(caminho) {
    try {
      const res = [];
      for await (const [nome, h] of (await this.#dir(partes(caminho))).entries()) res.push({ nome, dir: h.kind === 'directory' });
      return res.sort((a, b) => a.nome.localeCompare(b.nome));
    } catch (e) { if (naoExiste(e)) return []; throw e; }
  }
  async ler(caminho) {
    const p = partes(caminho), nome = p.pop();
    try {
      const f = await (await (await this.#dir(p)).getFileHandle(nome)).getFile();
      return { texto: await f.text(), modificado: f.lastModified };
    } catch (e) { if (naoExiste(e)) return null; throw e; }
  }
  async escrever(caminho, dados) {
    const p = partes(caminho), nome = p.pop();
    const h = await (await this.#dir(p, true)).getFileHandle(nome, { create: true });
    const w = await h.createWritable(); // só substitui o original no close()
    await w.write(dados);
    await w.close();
    return (await h.getFile()).lastModified;
  }
}

export class Memoria {
  constructor(ficheiros = {}, nome = 'memória') {
    this.nome = nome; this.soLeitura = false; this.relogio = 0;
    this.f = new Map(Object.entries(ficheiros).map(([k, v]) => [k, { texto: v, modificado: ++this.relogio }]));
  }
  async listar(caminho) {
    const pre = partes(caminho).map((x) => x + '/').join(''), vistos = new Map();
    for (const k of this.f.keys()) if (k.startsWith(pre)) {
      const r = k.slice(pre.length).split('/');
      vistos.set(r[0], { nome: r[0], dir: r.length > 1 });
    }
    return [...vistos.values()].sort((a, b) => a.nome.localeCompare(b.nome));
  }
  async ler(caminho) { return this.f.get(caminho) ?? null; }
  async escrever(caminho, dados) { this.f.set(caminho, { texto: dados, modificado: ++this.relogio }); return this.relogio; }
}

// Safari e Firefox: <input type=file webkitdirectory>
export class SoLeitura extends Memoria {
  constructor(lista) {
    super();
    this.soLeitura = true;
    for (const f of lista) {
      const p = partes(f.webkitRelativePath || f.name);
      this.nome = p[0];
      this.f.set(p.slice(1).join('/'), f);
    }
  }
  async ler(caminho) {
    const f = this.f.get(caminho);
    return f ? { texto: await f.text(), modificado: f.lastModified } : null;
  }
  async escrever() { throw new Error('A pasta está aberta só para leitura.'); }
}

export const podeEscolher = typeof globalThis.showDirectoryPicker === 'function';

// A pasta escolhida é recordada em IndexedDB.
function kv(modo, fn) {
  return new Promise((ok, falha) => {
    const r = indexedDB.open('taxi-report', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onerror = () => falha(r.error);
    r.onsuccess = () => {
      const q = fn(r.result.transaction('kv', modo).objectStore('kv'));
      q.onsuccess = () => { r.result.close(); ok(q.result); };
      q.onerror = () => { r.result.close(); falha(q.error); };
    };
  });
}

export async function escolherPasta() {
  const h = await showDirectoryPicker({ mode: 'readwrite', id: 'taxi-dados' });
  await kv('readwrite', (s) => s.put(h, 'dir')).catch(() => {});
  return new Pasta(h);
}

// {pasta} se já há permissão; {handle} se é preciso um clique; null se não há pasta recordada.
export async function ultimaPasta() {
  if (!podeEscolher) return null;
  try {
    const h = await kv('readonly', (s) => s.get('dir'));
    if (!h) return null;
    return (await h.queryPermission({ mode: 'readwrite' })) === 'granted' ? { pasta: new Pasta(h) } : { handle: h };
  } catch { return null; }
}

export async function reabrir(handle) {
  if ((await handle.requestPermission({ mode: 'readwrite' })) !== 'granted') throw new Error('Permissão recusada.');
  return new Pasta(handle);
}

// Demonstração: armazenamento privado do browser, sem tocar em nenhuma pasta.
export async function pastaDemo(repor) {
  try {
    const top = await navigator.storage.getDirectory();
    if (repor) await top.removeEntry('taxi-demo', { recursive: true }).catch(() => {});
    return new Pasta(await top.getDirectoryHandle('taxi-demo', { create: true }), 'demonstração');
  } catch { return new Memoria({}, 'demonstração (só em memória)'); }
}
