// Instalação como aplicação, versão em uso e atualizações. Comum às duas páginas.
import { versao } from './versao.js';
import { aviso, encher, h } from './ui.js';

const HORA = 3600000;
const instalada = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

export function iniciarAplicacao() {
  const faixa = h('div', { class: 'atualizacao', role: 'status', hidden: true });
  const procurar = h('button', { class: 'link', hidden: true }, 'Procurar atualizações');
  const instalar = h('button', { hidden: true }, 'Instalar aplicação');
  document.getElementById('hdr').after(faixa);
  document.body.append(h('footer', { id: 'pe' }, h('span', null, versao === 'dev' ? 'versão de desenvolvimento' : `versão ${versao}`), procurar, instalar));

  let pedido;
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); pedido = e; instalar.hidden = false; });
  addEventListener('appinstalled', () => { instalar.hidden = true; });
  instalar.onclick = () => { instalar.hidden = true; pedido.prompt(); };

  if (!('serviceWorker' in navigator)) return;
  if (versao === 'dev') { limparCopias(); return; }
  registar(faixa, procurar);
}

// Em desenvolvimento, uma cópia local só esconderia as alterações.
async function limparCopias() {
  for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
  for (const k of await caches.keys()) if (k.startsWith('taxi-report-')) await caches.delete(k);
}

async function registar(faixa, procurar) {
  const sw = navigator.serviceWorker;
  const propor = (texto, botao, acao) => {
    encher(faixa, h('span', null, texto), h('button', { class: 'primary', onclick: (e) => { e.target.disabled = true; acao(); } }, botao));
    faixa.hidden = false;
  };

  let reg, pedida = false, controlada = !!sw.controller;
  sw.addEventListener('controllerchange', () => {
    if (pedida) location.reload();
    else if (controlada) propor('A aplicação foi atualizada noutra janela.', 'Recarregar', () => location.reload()); // não interrompe quem está a escrever
    controlada = true;
  });
  try { reg = await sw.register('sw.js', { updateViaCache: 'none' }); } catch (e) { console.warn('Sem modo offline:', e); return; }

  const pronta = () => reg.waiting && sw.controller && propor('Há uma versão nova. Os seus dados mantêm-se.', 'Atualizar', () => {
    if (!reg.waiting) { location.reload(); return; }
    pedida = true;
    reg.waiting.postMessage('ativar');
  });
  const seguir = (w) => w?.addEventListener('statechange', () => { if (w.state === 'installed') pronta(); });
  pronta();
  seguir(reg.installing);
  reg.addEventListener('updatefound', () => seguir(reg.installing));

  // Verifica ao voltar à aplicação e de hora a hora, para quem a deixa sempre aberta.
  let ultima = Date.now();
  const verificar = () => { ultima = Date.now(); return reg.update(); };
  const talvez = () => { if (document.visibilityState === 'visible' && Date.now() - ultima > HORA / 4) verificar().catch(() => {}); };
  document.addEventListener('visibilitychange', talvez);
  setInterval(talvez, HORA);

  procurar.hidden = false;
  procurar.onclick = async () => {
    try {
      await verificar();
      if (reg.waiting) pronta();
      else aviso(reg.installing ? 'A descarregar uma versão nova…' : 'Já tem a versão mais recente.');
    } catch { aviso('Não foi possível verificar. Confirme a ligação à Internet.', true); }
  };
}

// iPhone: não há botão de instalar, e a aplicação instalada não herda os dados do Safari.
export const sugerirIphone = () => /iPhone|iPad/.test(navigator.userAgent) && !instalada();
