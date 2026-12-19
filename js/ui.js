// DOM, diálogos e avisos (adaptado do WABS). O texto entra sempre como nó de texto, nunca como HTML.
export function h(tag, attrs, ...filhos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  return juntar(el, filhos);
}
function juntar(el, filhos) {
  for (const f of filhos.flat(Infinity)) if (f !== null && f !== undefined && f !== false) el.append(f);
  return el;
}
export function encher(el, ...filhos) { el.replaceChildren(); return juntar(el, filhos); }

let caixa;
export function aviso(texto, erro = false) {
  if (!caixa) document.body.append(caixa = h('div', { class: 'toasts', role: 'status' }));
  const el = h('div', { class: erro ? 'toast error' : 'toast' }, texto);
  caixa.append(el);
  setTimeout(() => el.remove(), erro ? 8000 : 3000);
}

// Executa uma ação e mostra o erro, se houver.
export async function tentar(fn) {
  try { return await fn(); }
  catch (e) { if (e.name !== 'AbortError') { console.error(e); aviso(e.message, true); } }
}

// Diálogo com formulário. aoGravar(dados) pode lançar erro para o manter aberto.
export function dialogo({ titulo, corpo, ok = 'Gravar', cancelar = 'Cancelar', perigo, aoGravar, extra }) {
  return new Promise((resolver) => {
    const erro = h('p', { class: 'erro', role: 'alert' });
    const dlg = h('dialog', { class: 'dlg' });
    let res = false;
    dlg.append(h('form', {
      onsubmit: async (e) => {
        e.preventDefault();
        try { await aoGravar?.(Object.fromEntries(new FormData(e.target))); res = true; dlg.close(); }
        catch (x) { erro.textContent = x.message; }
      },
    }, h('h2', null, titulo), corpo, erro, h('div', { class: 'dlg-buttons' }, extra,
      h('button', { type: 'button', onclick: () => dlg.close() }, cancelar),
      ok && h('button', { type: 'submit', class: perigo ? 'danger' : 'primary' }, ok))));
    dlg.addEventListener('close', () => { dlg.remove(); resolver(res); });
    document.body.append(dlg);
    dlg.showModal();
  });
}

export async function copiar(texto) {
  await navigator.clipboard.writeText(texto);
  aviso('Copiado.');
}

export const num = (v, casas = 2) => (v === null || v === undefined ? '' :
  v.toLocaleString('pt-PT', { minimumFractionDigits: casas, maximumFractionDigits: casas, useGrouping: 'always' }));
export const dia = (d) => d.split('-').reverse().join('/');

export function registarSW() {
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
}
