// Página do motorista: preencher, rever e enviar. Tudo fica no telemóvel (localStorage).
import { calcular, codificarConfig, criarMensagem, dependencias, hoje, lerCampo, lerConfig, verificarRegras } from './nucleo.js';
import { lerSpecAtual } from './especificacoes.js';
import { iniciarAplicacao, sugerirIphone } from './atualizacao.js';
import { aviso, copiar, dia, encher, h, num, tentar } from './ui.js';

const app = document.getElementById('app'), hdr = document.getElementById('hdr');
const demo = new URLSearchParams(location.search).has('demo');
const PRE = demo ? 'taxi-demo.' : 'taxi.';
const ler = (k) => { try { return JSON.parse(localStorage.getItem(PRE + k)); } catch { return null; } };
const gravar = (k, v) => (v === null ? localStorage.removeItem(PRE + k) : localStorage.setItem(PRE + k, JSON.stringify(v)));

let cfg, spec;
const unidade = (c) => (c.unidade ? ' ' + c.unidade : '');

function cabecalho() {
  encher(hdr, h('span', { class: 'brand' }, h('img', { class: 'brand-icon', src: 'assets/icon-192.png', alt: '' }), 'Taxi Report'),
    demo && h('span', { class: 'mode demo' }, 'demonstração'), h('span', { class: 'spacer' }), cfg && h('span', { class: 'muted' }, cfg.nome));
}

function aplicarConfig(texto) {
  const nova = lerConfig(texto);
  if (cfg && cfg.id !== nova.id && !confirm(`Este telemóvel está configurado para ${cfg.nome}. Mudar para ${nova.nome}?`)) return;
  const mesmo = cfg?.id === nova.id;
  gravar('n', Math.max(mesmo ? ler('n') ?? 1 : 1, nova.n ?? 1));
  if (cfg && !mesmo) { gravar('historico', null); gravar('rascunho', null); gravar('pendente', null); }
  cfg = nova;
  gravar('config', cfg);
  aviso('Configuração guardada.');
}

function semConfig() {
  const cx = h('textarea', { rows: 4, placeholder: 'Cole aqui o link' });
  encher(app, h('div', { class: 'gate' }, h('h1', null, 'Configurar'),
    h('p', null, 'Abra o link que recebeu do gestor. Se instalou a aplicação e ela abriu vazia, cole aqui o mesmo link.'),
    cx, h('p', null, h('button', { class: 'primary grande', onclick: () => tentar(() => { aplicarConfig(cx.value); mostrar(); }) }, 'Configurar')),
    h('p', null, h('a', { href: '?demo' }, 'Experimentar com dados de demonstração'))));
}

function controlo(c, valor, mudar) {
  const base = { id: 'c-' + c.chave, name: c.chave, oninput: (e) => mudar(c.chave, e.target.value) };
  if (c.tipo === 'taxi') return h('select', base, h('option', { value: '' }, 'Escolher…'),
    cfg.taxis.map((t) => h('option', { value: t, selected: t === valor }, t)));
  const tipo = { data: 'date', hora: 'time' }[c.tipo] ?? 'text';
  return h('input', { ...base, type: tipo, value: valor ?? '', maxLength: c.max ?? 200, autocomplete: 'off',
    inputMode: c.tipo === 'decimal' ? 'decimal' : c.tipo === 'inteiro' ? 'numeric' : null });
}

function formulario() {
  const r = ler('rascunho') ?? { textos: { data: hoje() } };
  const erros = {}, calcs = {};
  const avisos = h('div');
  let tentou = false;

  const avaliarTudo = () => {
    const valores = {}, falhas = {};
    for (const c of spec.campo) {
      const x = lerCampo(c, r.textos[c.chave]);
      valores[c.chave] = x.valor;
      if (x.erro) falhas[c.chave] = x.erro;
    }
    const ctx = { percentagem: cfg.pct };
    const calculados = calcular(spec, valores, ctx);
    const pronto = (f) => [...dependencias(spec, f)].every((k) => !falhas[k]);
    const regras = verificarRegras({ ...spec, regra: spec.regra.filter((x) => pronto(x.quando)) }, valores, calculados, ctx);
    return { valores, falhas, calculados, pronto, regras };
  };

  const atualizar = () => {
    const e = avaliarTudo();
    for (const c of spec.campo) {
      // Antes de tentar enviar, só assinala o que está mal escrito, não o que falta.
      const msg = tentou || r.textos[c.chave] ? e.falhas[c.chave] : null;
      erros[c.chave].textContent = msg ?? '';
      document.getElementById('c-' + c.chave)?.setAttribute('aria-invalid', !!msg);
    }
    for (const c of spec.calculado) {
      const ok = e.pronto(c.formula), v = e.calculados[c.chave], neg = ok && v < 0 && c.rotulo_negativo;
      encher(calcs[c.chave], h('span', null, neg ? c.rotulo_negativo : c.rotulo),
        h('strong', null, ok ? num(neg ? -v : v, c.casas ?? 2) + unidade(c) : '—'));
    }
    encher(avisos, e.regras.map((x) => h('p', { class: 'banner ' + (x.nivel === 'erro' ? 'error' : 'warn') }, x.mensagem)));
    return e;
  };
  const mudar = (k, v) => { r.textos[k] = v; gravar('rascunho', r); atualizar(); };

  const campo = (c) => h('div', { class: 'field' }, h('label', { htmlFor: 'c-' + c.chave }, c.rotulo, c.obrigatorio && h('span', { class: 'obr', title: 'Obrigatório' }, ' *')),
    controlo(c, r.textos[c.chave], mudar), erros[c.chave] = h('span', { class: 'erro' }));
  const blocos = [];
  for (const c of spec.campo) {
    if (c.grupo && blocos.at(-1)?.grupo === c.grupo) blocos.at(-1).campos.push(c); else blocos.push({ grupo: c.grupo, campos: [c] });
  }

  const submeter = (ev) => {
    ev.preventDefault();
    tentou = true;
    const e = atualizar();
    const mau = spec.campo.find((c) => e.falhas[c.chave]);
    if (mau) { document.getElementById('c-' + mau.chave).focus(); return; }
    if (e.regras.some((x) => x.nivel === 'erro')) { avisos.scrollIntoView({ block: 'center' }); return; }
    const envio = { n: ler('n') ?? 1, motorista: cfg.id, motorista_nome: cfg.nome, corrige: r.corrige };
    gravar('pendente', { ...criarMensagem(spec, e.valores, e.calculados, envio), n: envio.n, textos: r.textos, corrige: r.corrige,
      avisos: e.regras.map((x) => x.mensagem), total: e.calculados.total, enviado: false });
    mostrar();
  };

  encher(app, h('form', { class: 'form', noValidate: true, onsubmit: submeter },
    h('div', { class: 'page-head' }, h('h1', null, spec.titulo), h('a', { href: '#historico' }, 'Enviados')),
    r.corrige && h('p', { class: 'banner warn' }, `A corrigir o relatório nº ${r.corrige.n}. `,
      h('button', { type: 'button', class: 'link', onclick: () => { gravar('rascunho', null); mostrar(); } }, 'Desistir')),
    h('p', { class: 'muted' }, 'Pode preencher os valores iniciais agora e o resto no fim do turno. O que escrever fica guardado.'),
    blocos.map((b) => (b.grupo ? h('fieldset', null, h('legend', null, b.grupo), h('div', { class: 'par' }, b.campos.map(campo))) : b.campos.map(campo))),
    h('section', { class: 'resumo' }, spec.calculado.map((c) => (calcs[c.chave] = h('div', { class: c.destaque ? 'destaque' : '' })))),
    avisos, h('button', { type: 'submit', class: 'primary grande' }, 'Rever e enviar'),
    sugerirIphone() && h('p', { class: 'small muted' }, 'Para instalar no iPhone: Partilhar > Adicionar ao ecrã principal. Na primeira abertura, cole lá o link que recebeu do gestor.')));
  atualizar();
}

function enviar() {
  const p = ler('pendente');
  const assunto = `${spec.titulo} #${p.n} - ${cfg.nome}`;
  const enviado = () => {
    if (!p.enviado) {
      p.enviado = true;
      gravar('n', p.n + 1);
      gravar('historico', [{ ...p, quando: hoje() }, ...(ler('historico') ?? [])].slice(0, 60));
      gravar('rascunho', null);
      gravar('pendente', p);
    }
    enviar();
  };
  const abrir = (url) => () => { enviado(); location.href = url; };
  const t = encodeURIComponent(p.texto), tMail = encodeURIComponent(p.texto.replaceAll('\n', '\r\n'));
  encher(app, h('div', { class: 'form' }, h('h1', null, p.enviado ? `Relatório nº ${p.n}` : 'Rever e enviar'),
    !p.enviado && p.avisos.map((a) => h('p', { class: 'banner warn' }, a)),
    p.enviado && h('p', { class: 'banner ok' }, 'Confirme que carregou em enviar na outra aplicação. Se não o fez, pode repetir aqui: não fica duplicado.'),
    h('pre', { class: 'mensagem' }, p.texto),
    h('div', { class: 'envio' },
      h('button', { class: 'grande wa', onclick: abrir(`https://wa.me/${cfg.w ?? ''}?text=${t}`) }, 'WhatsApp'),
      h('button', { class: 'grande', onclick: abrir(`mailto:${cfg.e ?? ''}?subject=${encodeURIComponent(assunto)}&body=${tMail}`) }, 'Email'),
      navigator.share && h('button', { class: 'grande', onclick: () => tentar(async () => { await navigator.share({ text: p.texto }); enviado(); }) }, 'Outra aplicação…'),
      h('button', { class: 'grande', onclick: () => tentar(async () => { await copiar(p.texto); enviado(); }) }, 'Copiar texto')),
    h('p', null, p.enviado
      ? h('button', { class: 'primary grande', onclick: () => { gravar('pendente', null); mostrar(); } }, 'Novo turno')
      : h('button', { class: 'grande', onclick: () => { gravar('pendente', null); mostrar(); } }, 'Voltar e alterar'))));
}

function historico() {
  const lista = ler('historico') ?? [];
  encher(app, h('div', { class: 'form' }, h('div', { class: 'page-head' }, h('h1', null, 'Enviados'), h('a', { href: '#' }, 'Voltar')),
    !lista.length && h('p', { class: 'empty' }, 'Ainda não enviou relatórios.'),
    lista.map((p) => h('details', { class: 'card' }, h('summary', null, h('span', null, `Nº ${p.n} · ${dia(p.textos.data)} · táxi ${p.textos.taxi}`), h('strong', null, num(p.total) + ' €')),
      h('pre', { class: 'mensagem' }, p.texto),
      h('div', { class: 'btns' },
        h('button', { onclick: () => { gravar('pendente', p); location.hash = ''; } }, 'Enviar de novo'),
        h('button', { onclick: () => {
          const r = ler('rascunho');
          if (r && Object.keys(r.textos).length > 1 && !confirm('Há um turno por acabar, que será apagado. Continuar?')) return;
          gravar('rascunho', { textos: p.textos, corrige: { n: p.n, ref: p.ref } }); gravar('pendente', null); location.hash = '';
        } }, 'Corrigir'))))));
}

function mostrar() {
  cabecalho();
  window.scrollTo(0, 0);
  if (!cfg) semConfig();
  else if (location.hash === '#historico') historico();
  else if (ler('pendente')) enviar();
  else formulario();
}

// O link de configuração traz os dados depois do #, que não são enviados ao servidor.
function verFragmento() {
  if (!location.hash.startsWith('#c=')) return;
  const f = location.hash;
  history.replaceState(null, '', location.pathname + location.search);
  return tentar(() => aplicarConfig(f));
}

addEventListener('hashchange', async () => { await verFragmento(); mostrar(); });

tentar(async () => {
  cfg = ler('config');
  spec = await lerSpecAtual();
  if (demo && !cfg) {
    const { FROTA, gerar } = await import('./exemplo.js');
    const m = FROTA.motorista[1];
    aplicarConfig(codificarConfig({ id: m.codigo, nome: m.nome, pct: m.percentagem, taxis: FROTA.taxi.map((t) => t.numero), n: gerar(spec).proximo(m.codigo) }));
  }
  await verFragmento();
  mostrar();
});
iniciarAplicacao();
navigator.storage?.persist?.().catch(() => {}); // pede ao browser que não apague o histórico
