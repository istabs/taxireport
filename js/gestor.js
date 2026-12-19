// Página do gestor: importar mensagens, consultar turnos, relatórios, alertas e frota.
import { codificarConfig, ehNumero, casasDe, tituloDe } from './nucleo.js';
import { Repositorio, folhaTurnos, idValido } from './repositorio.js';
import { agrupar, alertas, COLUNAS, idDe, somar, validos } from './relatorios.js';
import { escolherPasta, pastaDemo, podeEscolher, reabrir, SoLeitura, ultimaPasta } from './armazenamento.js';
import { lerSpec, lerSpecAtual } from './especificacoes.js';
import { iniciarAplicacao } from './atualizacao.js';
import { criarXlsx } from './xlsx.js';
import { aviso, copiar, dia, dialogo, encher, h, num, tentar } from './ui.js';

const app = document.getElementById('app'), hdr = document.getElementById('hdr');
const q = new URLSearchParams(location.search), demo = q.has('demo');
let repo = null, spec = null, entrada = '';
const filtro = { mes: null, taxi: '', motorista: '', grupo: 'taxi' };
const leitura = () => repo.armazem.soLeitura;

const PAGINAS = [['importar', 'Importar', importar], ['turnos', 'Turnos', turnos], ['relatorios', 'Relatórios', relatorios], ['alertas', 'Alertas', paginaAlertas], ['frota', 'Frota', frota]];
const GRUPOS = { taxi: 'Táxi', motorista: 'Motorista', data: 'Dia', mes: 'Mês' };

// ---------- Estrutura ----------

function cabecalho() {
  encher(hdr, h('a', { class: 'brand', href: '#importar' }, h('img', { class: 'brand-icon', src: 'assets/icon-192.png', alt: '' }), 'Taxi Report'),
    repo && !demo && h('span', { class: 'folder' }, '📁 ' + repo.armazem.nome),
    repo && h('span', { class: 'mode ' + (demo ? 'demo' : leitura() ? 'ro' : 'rw') }, demo ? 'demonstração' : leitura() ? 'só leitura' : 'edição'),
    h('span', { class: 'spacer' }),
    demo && [h('a', { class: 'btn', href: '?demo=repor' }, 'Repor demonstração'), h('a', { class: 'btn', href: location.pathname }, 'Sair da demonstração')],
    repo && !demo && (podeEscolher ? h('button', { onclick: abrirOutra }, 'Trocar pasta…') : entradaPasta('Abrir outra pasta…')));
}

const abrirOutra = () => tentar(async () => usar(await escolherPasta()));
const entradaPasta = (rotulo) => h('label', { class: 'btn' }, rotulo, h('input', { type: 'file', webkitdirectory: true, hidden: true,
  onchange: (e) => e.target.files.length && tentar(() => usar(new SoLeitura(e.target.files))) }));

function portao(handle) {
  cabecalho();
  encher(app, h('div', { class: 'gate' }, h('h1', null, 'Taxi Report · Gestor'),
    h('p', null, 'Os dados ficam em ficheiros de texto (.toml) numa pasta deste computador. Não há servidor nem base de dados.'),
    handle && h('p', null, h('button', { class: 'primary', onclick: () => tentar(async () => usar(await reabrir(handle))) }, `Reabrir pasta «${handle.name}»`)),
    podeEscolher ? h('p', null, h('button', { class: handle ? '' : 'primary', onclick: abrirOutra }, 'Escolher pasta de dados…'))
      : [h('p', { class: 'banner warn' }, 'Este browser não permite gravar em pastas. Pode consultar os dados; para editar, use Chrome ou Edge.'), h('p', null, entradaPasta('Abrir pasta (só leitura)…'))],
    h('p', null, h('a', { href: '?demo' }, 'Experimentar com dados de demonstração'))));
}

async function usar(armazem) {
  const r = new Repositorio(armazem, lerSpec);
  await r.carregar();
  repo = r; filtro.mes = null; filtro.taxi = filtro.motorista = ''; entrada = '';
  if (!location.hash) history.replaceState(null, '', repo.frota.motorista.length ? '#importar' : '#frota');
  mostrar();
}

function mostrar() {
  if (!repo) return;
  const atual = PAGINAS.find((p) => '#' + p[0] === location.hash) ?? PAGINAS[0];
  cabecalho();
  const n = alertasDoMes().length;
  const corpo = h('div');
  encher(app, h('nav', { class: 'tabs' }, PAGINAS.map(([id, t]) => h('a', { href: '#' + id, class: id === atual[0] ? 'on' : '', 'aria-current': id === atual[0] ? 'page' : null },
    t, id === 'alertas' && n > 0 && h('span', { class: 'conta' }, n)))),
  repo.erros.length > 0 && h('div', { class: 'banner error' }, h('strong', null, 'Há ficheiros que não foram lidos. Não entram nos relatórios até serem corrigidos:'),
    h('ul', null, repo.erros.map((e) => h('li', null, e)))), corpo);
  atual[2](corpo);
}

const meses = () => [...new Set(repo.registos.map((r) => r.data.slice(0, 7)))].sort().reverse();
const mesAtual = () => filtro.mes ?? meses()[0] ?? '';
const noMes = (r) => !mesAtual() || r.data.startsWith(mesAtual());
const alertasDoMes = () => alertas(repo.registos).filter(noMes);
const nomeMes = (m) => { const t = new Date(m + '-15').toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' }); return t[0].toUpperCase() + t.slice(1); };

const escolha = (rotulo, valor, opcoes, mudar) => h('select', { 'aria-label': rotulo, onchange: (e) => { mudar(e.target.value); mostrar(); } },
  opcoes.map(([v, t]) => h('option', { value: v, selected: v === valor }, t)));
const escolhaMes = () => escolha('Mês', mesAtual(), [...meses().map((m) => [m, nomeMes(m)]), ['', 'Todos os meses']], (v) => { filtro.mes = v; });

const tabela = (colunas, linhas, rodape) => h('div', { class: 'rolar' }, h('table', { class: 'list' },
  h('thead', null, h('tr', null, colunas.map((c) => h('th', { class: c.num ? 'num' : '' }, c.t)))), h('tbody', null, linhas), rodape && h('tfoot', null, rodape)));
const tdN = (v, casas) => h('td', { class: 'num' + (v < 0 ? ' neg' : '') }, num(v, casas));
const vazio = (texto) => h('p', { class: 'empty' }, texto);

// ---------- Importar ----------

const ESTADOS = { novo: ['done', 'Novo'], aviso: ['stuck', 'Verificar'], duplicado: ['cancelled', 'Já importado'], erro: ['bad', 'Erro'] };

function importar(el) {
  if (leitura()) { encher(el, h('p', { class: 'banner warn' }, 'A pasta está aberta só para leitura.')); return; }
  const cx = h('textarea', { class: 'colar', rows: 9, value: entrada, placeholder: 'Cole aqui as mensagens do WhatsApp ou do email. Pode colar a conversa toda: o resto é ignorado.',
    oninput: () => { entrada = cx.value; analisar(); } });
  const res = h('div');
  let vez = 0;
  const analisar = () => tentar(async () => {
    const minha = ++vez;
    const itens = await repo.analisar(entrada);
    if (minha !== vez) return;
    if (!entrada.trim()) { encher(res); return; }
    if (!itens.length) { encher(res, h('p', { class: 'banner warn' }, 'Não encontrei nenhum relatório neste texto.')); return; }
    const escolhidos = new Set(itens.filter((i) => i.estado === 'novo' || (i.estado === 'aviso' && !i.alterado)));
    const botao = h('button', { class: 'primary', onclick: () => tentar(async () => {
      botao.disabled = true;
      try {
        const n = await repo.acrescentar([...escolhidos].map((i) => i.registo));
        entrada = '';
        filtro.mes = null;
        aviso(n === 1 ? '1 turno gravado.' : `${n} turnos gravados.`);
      } finally { mostrar(); }
    }) });
    const pintar = () => { botao.textContent = `Gravar ${escolhidos.size} ${escolhidos.size === 1 ? 'turno' : 'turnos'}`; botao.disabled = !escolhidos.size; };
    encher(res, tabela([{ t: '' }, { t: 'Nº', num: 1 }, { t: 'Motorista' }, { t: 'Táxi' }, { t: 'Data' }, { t: 'Horas' }, { t: 'Valor €', num: 1 }, { t: 'A entregar €', num: 1 }, { t: 'Estado' }],
      itens.map((i) => {
        const r = i.registo ?? {}, pode = i.estado === 'novo' || i.estado === 'aviso';
        return h('tr', null, h('td', null, pode && h('input', { type: 'checkbox', checked: escolhidos.has(i), 'aria-label': `Gravar nº ${i.n}`,
          onchange: (e) => { escolhidos[e.target.checked ? 'add' : 'delete'](i); pintar(); } })),
        h('td', { class: 'num' }, i.n), h('td', null, r.motorista_nome), h('td', null, r.taxi), h('td', null, r.data && dia(r.data)),
        h('td', null, r.inicio && `${r.inicio}–${r.fim ?? '?'}`), tdN(r.valor), tdN(r.total),
        h('td', null, h('span', { class: 'badge ' + ESTADOS[i.estado][0] }, ESTADOS[i.estado][1]), i.notas.map((n) => h('div', { class: 'small' }, n))));
      })), h('p', null, botao));
    pintar();
  });
  encher(el, h('div', { class: 'page-head' }, h('h1', null, 'Importar mensagens'), h('div', { class: 'btns' },
    demo && h('button', { onclick: () => tentar(async () => { cx.value = entrada = (await import('./exemplo.js')).mensagemExemplo(spec); analisar(); }) }, 'Inserir mensagem de exemplo'),
    h('label', { class: 'btn' }, 'Abrir conversa exportada (.txt)…', h('input', { type: 'file', accept: '.txt,text/plain', hidden: true,
      onchange: (e) => tentar(async () => { cx.value = entrada = await e.target.files[0].text(); analisar(); }) })))), cx, res);
  analisar();
}

// ---------- Turnos ----------

const ESTADO_REG = { valido: ['done', 'Válido'], corrigido: ['cancelled', 'Corrigido'], anulado: ['cancelled', 'Anulado'] };

function turnos(el) {
  const doMes = repo.registos.filter(noMes);
  const rs = doMes.filter((r) => (!filtro.taxi || r.taxi === filtro.taxi) && (!filtro.motorista || r.motorista === filtro.motorista)).reverse();
  const opcoes = (k, nome, todos) => [['', todos], ...agrupar(repo.registos, k).map((g) => [g.chave, nome(g)])];
  const s = somar(validos(rs));
  encher(el, h('div', { class: 'page-head' }, h('h1', null, 'Turnos')),
    h('div', { class: 'filters' }, escolhaMes(),
      escolha('Táxi', filtro.taxi, opcoes('taxi', (g) => 'Táxi ' + g.chave, 'Todos os táxis'), (v) => { filtro.taxi = v; }),
      escolha('Motorista', filtro.motorista, opcoes('motorista', (g) => g.registos.at(-1).motorista_nome, 'Todos os motoristas'), (v) => { filtro.motorista = v; }),
      h('span', { class: 'muted' }, `${s.turnos} válidos · ${num(s.valor)} € · a entregar ${num(s.total)} €`)),
    !rs.length ? vazio('Sem turnos.') : tabela([{ t: 'Data' }, { t: 'Horas' }, { t: 'Táxi' }, { t: 'Motorista' }, { t: 'Nº', num: 1 }, { t: 'Km', num: 1 }, { t: 'Valor €', num: 1 }, { t: 'Gasóleo €', num: 1 }, { t: 'Multibanco €', num: 1 }, { t: 'A entregar €', num: 1 }, { t: 'Estado' }],
      rs.map((r) => h('tr', { class: r.estado === 'valido' ? '' : 'fora' }, h('td', null, h('button', { class: 'ligacao', onclick: () => detalhe(r) }, dia(r.data))),
        h('td', null, `${r.inicio}–${r.fim}`), h('td', null, r.taxi), h('td', null, r.motorista_nome), h('td', { class: 'num' }, r.n),
        tdN(r.km, 0), tdN(r.valor), tdN(r.gasoleo), tdN(r.multibanco), tdN(r.total), h('td', null, h('span', { class: 'badge ' + ESTADO_REG[r.estado][0] }, ESTADO_REG[r.estado][1]))))));
}

async function detalhe(r) {
  const sp = await repo.spec(r.form, r.versao);
  const val = (c, casas) => (r[c.chave] === null || r[c.chave] === undefined ? '—' : typeof r[c.chave] === 'number' ? num(r[c.chave], casas) : c.tipo === 'data' ? dia(r[c.chave]) : r[c.chave]);
  const motivo = h('input', { type: 'text', name: 'motivo', maxLength: 200 });
  await dialogo({
    titulo: `Turno nº ${r.n} · ${r.motorista_nome}`, cancelar: 'Fechar', perigo: !r.anulado,
    ok: leitura() || r.estado === 'corrigido' ? null : r.anulado ? 'Repor turno' : 'Anular turno',
    corpo: [h('dl', { class: 'ficha' }, [...sp.campo.map((c) => [tituloDe(c), val(c, ehNumero(c) ? casasDe(c) : 0)]), ['Percentagem', num(r.percentagem, 0) + ' %'],
      ...sp.calculado.map((c) => [c.rotulo, val(c, c.casas ?? 2)])].map(([a, b]) => [h('dt', null, a), h('dd', null, b)])),
    r.alterado && h('p', { class: 'banner warn' }, 'O texto desta mensagem foi alterado antes de ser importado.'),
    r.estado === 'corrigido' && h('p', { class: 'banner warn' }, 'Substituído por uma correção do motorista.'),
    r.anulado && h('p', { class: 'banner warn' }, `Anulado: ${r.motivo}`),
    h('p', { class: 'small muted' }, `${r.caminho} · ref. ${r.ref}`),
    !leitura() && r.estado === 'valido' && h('label', null, 'Motivo da anulação', motivo)],
    aoGravar: async () => {
      const m = motivo.value.trim();
      if (!r.anulado && !m) throw new Error('Indique o motivo da anulação.');
      await repo.anular(idDe(r), r.anulado ? null : m);
      mostrar();
    },
  });
}

// ---------- Relatórios ----------

function agrupados() {
  const rs = validos(repo.registos.filter(noMes)).map((r) => ({ ...r, mes: r.data.slice(0, 7) }));
  return { rs, grupos: agrupar(rs, filtro.grupo) };
}
const nomeGrupo = (g, k) => ({ taxi: () => 'Táxi ' + g.chave, motorista: () => g.registos.at(-1).motorista_nome, data: () => dia(g.chave), mes: () => nomeMes(g.chave) })[k]();

function relatorios(el) {
  const { rs, grupos } = agrupados(), t = somar(rs);
  const destaque = (rotulo, v) => h('div', { class: 'kpi' }, h('span', null, rotulo), h('strong', null, v));
  const celulas = (g) => COLUNAS.map(([k, , c]) => tdN(g[k], c));
  encher(el, h('div', { class: 'page-head' }, h('h1', null, 'Relatórios'), h('div', { class: 'btns nao-imprimir' },
    h('button', { onclick: () => print() }, 'Imprimir / PDF'), h('button', { class: 'primary', disabled: !repo.registos.length, onclick: () => tentar(excel) }, leitura() || demo ? 'Descarregar Excel' : 'Gravar Excel'))),
  h('div', { class: 'filters' }, escolhaMes(), escolha('Agrupar', filtro.grupo, Object.entries(GRUPOS).map(([k, v]) => [k, 'Por ' + v.toLowerCase()]), (v) => { filtro.grupo = v; })),
  !rs.length ? vazio('Sem turnos neste período.') : [
    h('div', { class: 'kpis' }, destaque('Valor dos turnos', num(t.valor) + ' €'), destaque('Total a entregar', num(t.total) + ' €'), destaque('Turnos', num(t.turnos, 0)),
      destaque('Quilómetros', num(t.km, 0)), destaque('Por km', num(t.eur_km) + ' €'), destaque('Por hora', num(t.eur_h) + ' €')),
    tabela([{ t: GRUPOS[filtro.grupo] }, ...COLUNAS.map(([, x]) => ({ t: x, num: 1 }))],
      grupos.map((g) => h('tr', null, h('td', null, ['taxi', 'motorista'].includes(filtro.grupo)
        ? h('button', { class: 'ligacao', onclick: () => { filtro.taxi = filtro.motorista = ''; filtro[filtro.grupo] = g.chave; location.hash = '#turnos'; } }, nomeGrupo(g, filtro.grupo)) : nomeGrupo(g, filtro.grupo)), celulas(g))),
      h('tr', null, h('td', null, 'Total'), celulas(t))),
  ]);
}

// Todos os meses, para alimentar tabelas dinâmicas ou Power Query.
async function excel() {
  const todos = validos(repo.registos).map((r) => ({ ...r, mes: r.data.slice(0, 7) }));
  const resumo = (nome, chave) => ({
    nome, colunas: [{ titulo: 'Mês', tipo: 'texto' }, { titulo: GRUPOS[chave], tipo: 'texto', largura: 24 }, ...COLUNAS.map(([, t, c]) => ({ titulo: t, tipo: 'n' + c }))],
    linhas: agrupar(todos, 'mes').flatMap((m) => agrupar(m.registos, chave).map((g) => [m.chave, chave === 'motorista' ? g.registos.at(-1).motorista_nome : g.chave, ...COLUNAS.map(([k]) => g[k])])),
  });
  const blob = criarXlsx([folhaTurnos(spec, todos), resumo('Por táxi', 'taxi'), resumo('Por motorista', 'motorista')]);
  if (leitura() || demo) {
    const a = h('a', { href: URL.createObjectURL(blob), download: 'turnos.xlsx' });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    return;
  }
  try { await repo.armazem.escrever('relatorios/turnos.xlsx', blob); }
  catch (e) { throw new Error(`Não foi possível gravar relatorios/turnos.xlsx. Se estiver aberto no Excel, feche-o e repita. (${e.message})`); }
  aviso('Gravado em relatorios/turnos.xlsx.');
}

// ---------- Alertas ----------

function paginaAlertas(el) {
  const as = alertasDoMes();
  encher(el, h('div', { class: 'page-head' }, h('h1', null, 'Alertas')), h('div', { class: 'filters' }, escolhaMes()),
    !as.length ? vazio('Nada a assinalar.') : tabela([{ t: 'Data' }, { t: 'Tipo' }, { t: 'O que verificar' }],
      as.map((a) => h('tr', null, h('td', null, dia(a.data)), h('td', null, h('span', { class: 'badge stuck' }, a.tipo)), h('td', null, a.texto)))));
}

// ---------- Frota ----------

const campoDlg = (rotulo, attrs) => h('label', null, rotulo, h('input', { type: 'text', autocomplete: 'off', ...attrs }));

function frota(el) {
  const { taxi, motorista, geral } = repo.frota, ro = leitura();
  const alterar = async (fn) => { await repo.alterarFrota(fn); mostrar(); };

  const novoTaxi = () => dialogo({ titulo: 'Novo táxi', corpo: campoDlg('Número', { name: 'numero', maxLength: 12 }), aoGravar: ({ numero }) => alterar((f) => {
    numero = numero.trim();
    if (!idValido(numero)) throw new Error('Use só letras sem acentos, algarismos e hífen.');
    if (f.taxi.some((t) => t.numero === numero)) throw new Error('Esse táxi já existe.');
    f.taxi.push({ numero });
  }) });
  const tirarTaxi = (t) => dialogo({ titulo: `Retirar o táxi ${t.numero}?`, ok: 'Retirar', perigo: true, corpo: h('p', null, 'Os turnos já gravados mantêm-se. Envie novos links aos motoristas para o táxi deixar de aparecer.'),
    aoGravar: () => alterar((f) => { f.taxi = f.taxi.filter((x) => x.numero !== t.numero); }) });

  const editarMotorista = (m) => dialogo({ titulo: m ? `Editar ${m.nome}` : 'Novo motorista',
    corpo: [campoDlg('Nome', { name: 'nome', value: m?.nome ?? '', maxLength: 60 }), campoDlg('Percentagem a entregar', { name: 'pct', value: String(m?.percentagem ?? 60).replace('.', ','), inputMode: 'decimal' }),
      m && h('label', { class: 'linha' }, h('input', { type: 'checkbox', name: 'ativo', checked: m.ativo !== false }), 'Ativo'),
      m && h('p', { class: 'small muted' }, 'Uma nova percentagem só se aplica aos turnos importados a partir de agora. Importe primeiro os pendentes e depois envie um novo link ao motorista.')],
    aoGravar: (d) => alterar((f) => {
      const nome = d.nome.replace(/\s+/g, ' ').trim(), pct = Number(d.pct.replace(',', '.'));
      if (!nome) throw new Error('Falta o nome.');
      if (!d.pct.trim() || !(pct >= 0 && pct <= 100)) throw new Error('A percentagem tem de estar entre 0 e 100.');
      if (m) Object.assign(f.motorista.find((x) => x.codigo === m.codigo), { nome, percentagem: pct, ativo: !!d.ativo });
      else {
        const maior = Math.max(0, ...f.motorista.map((x) => Number(x.codigo.match(/^M(\d+)$/)?.[1] ?? 0)));
        f.motorista.push({ codigo: 'M' + String(maior + 1).padStart(2, '0'), nome, percentagem: pct, ativo: true });
      }
    }) });

  const contactos = () => dialogo({ titulo: 'Receção dos relatórios',
    corpo: [campoDlg('WhatsApp do gestor, com indicativo (351…)', { name: 'whatsapp', value: geral.whatsapp, inputMode: 'tel' }), campoDlg('Email do gestor', { name: 'email', value: geral.email }),
      campoDlg('Endereço público da aplicação (https://…)', { name: 'endereco', value: geral.endereco })],
    aoGravar: (d) => alterar((f) => {
      const whatsapp = d.whatsapp.replace(/[\s+()-]/g, ''), email = d.email.trim(), endereco = d.endereco.trim();
      if (whatsapp && !/^\d{9,15}$/.test(whatsapp)) throw new Error('Número de WhatsApp inválido.');
      if (/^9\d{8}$/.test(whatsapp)) throw new Error('Falta o indicativo do país (ex.: 351).');
      if (email && !/^[^\s@?&]+@[^\s@?&]+$/.test(email)) throw new Error('Email inválido.');
      if (endereco && !/^https:\/\/[^\s#?]+$/.test(endereco)) throw new Error('O endereço tem de começar por https:// e não ter # nem ?.');
      f.geral = { ...f.geral, whatsapp, email, endereco };
    }) });

  const link = (m) => {
    const base = geral.endereco ? geral.endereco.replace(/(index\.html|\/)?$/, '/') : new URL('./', location.href.split(/[?#]/)[0]).href;
    const local = /^https?:\/\/(localhost|127\.|\[)/.test(base);
    const n = Math.max(0, ...repo.registos.filter((r) => r.motorista === m.codigo).map((r) => r.n)) + 1;
    const url = `${base}#c=${codificarConfig({ id: m.codigo, nome: m.nome, pct: m.percentagem, taxis: taxi.map((t) => t.numero), n, ...(geral.whatsapp && { w: geral.whatsapp }), ...(geral.email && { e: geral.email }) })}`;
    const msg = `Olá, ${m.nome}. Abra este link no telemóvel para configurar os relatórios de turno: ${url}`;
    return dialogo({ titulo: `Link de ${m.nome}`, ok: null, cancelar: 'Fechar',
      corpo: [local && h('p', { class: 'banner warn' }, 'Este endereço só funciona neste computador. Publique a aplicação e indique o endereço público em "Receção dos relatórios".'),
        !taxi.length && h('p', { class: 'banner warn' }, 'Ainda não há táxis na frota.'),
        h('p', null, 'Configura o telemóvel com o nome, a percentagem, os táxis e os seus contactos. Envie-o só a este motorista.'), h('textarea', { class: 'colar', rows: 5, readOnly: true, value: url })],
      extra: [h('a', { class: 'btn', href: `https://wa.me/?text=${encodeURIComponent(msg)}`, target: '_blank', rel: 'noopener' }, 'Enviar por WhatsApp'), h('button', { type: 'button', class: 'primary', onclick: () => tentar(() => copiar(url)) }, 'Copiar link')] });
  };

  encher(el,
    h('div', { class: 'page-head' }, h('h1', null, 'Frota')),
    !motorista.length && !repo.bloqueados.has('frota.toml') && h('p', { class: 'banner ok' }, 'Para começar: acrescente os táxis e os motoristas, indique onde quer receber os relatórios e envie a cada motorista o seu link.'),
    h('div', { class: 'page-head' }, h('h2', null, `Táxis (${taxi.length})`), !ro && h('button', { onclick: novoTaxi }, 'Novo táxi')),
    h('div', { class: 'chips' }, taxi.map((t) => h('span', { class: 'chip' }, t.numero, !ro && h('button', { class: 'link', title: 'Retirar', 'aria-label': `Retirar o táxi ${t.numero}`, onclick: () => tirarTaxi(t) }, '×')))),
    h('div', { class: 'page-head' }, h('h2', null, `Motoristas (${motorista.length})`), !ro && h('button', { onclick: () => editarMotorista() }, 'Novo motorista')),
    motorista.length > 0 && tabela([{ t: 'Código' }, { t: 'Nome' }, { t: 'A entregar', num: 1 }, { t: 'Estado' }, { t: '' }], motorista.map((m) => h('tr', { class: m.ativo === false ? 'fora' : '' },
      h('td', null, m.codigo), h('td', null, m.nome), h('td', { class: 'num' }, String(m.percentagem).replace('.', ',') + ' %'), h('td', null, m.ativo === false ? 'Inativo' : 'Ativo'),
      h('td', { class: 'actions' }, m.ativo !== false && h('button', { onclick: () => link(m) }, 'Link…'), ' ', !ro && h('button', { onclick: () => editarMotorista(m) }, 'Editar…'))))),
    h('div', { class: 'page-head' }, h('h2', null, 'Receção dos relatórios'), !ro && h('button', { onclick: contactos }, 'Editar…')),
    h('dl', { class: 'ficha' }, [['WhatsApp', geral.whatsapp], ['Email', geral.email], ['Endereço da aplicação', geral.endereco]].map(([a, b]) => [h('dt', null, a), h('dd', null, b || '—')])));
}

// ---------- Arranque ----------

addEventListener('hashchange', mostrar);
addEventListener('focus', async () => {
  if (!repo || leitura() || document.querySelector('dialog[open]')) return;
  try { if (await repo.mudou()) { await repo.carregar(); aviso('Ficheiros alterados no disco; vista atualizada.'); mostrar(); } } catch { /* pasta indisponível: o erro surge ao gravar */ }
});

tentar(async () => {
  cabecalho();
  spec = await lerSpecAtual();
  if (demo) {
    const pasta = await pastaDemo(q.get('demo') === 'repor');
    if (q.get('demo') === 'repor') history.replaceState(null, '', location.pathname + '?demo' + location.hash);
    if (!(await pasta.ler('frota.toml'))) {
      const { FROTA, gerar } = await import('./exemplo.js');
      const r = new Repositorio(pasta, lerSpec);
      await r.acrescentar(gerar(spec).registos);
      await r.alterarFrota((f) => Object.assign(f, structuredClone(FROTA)));
    }
    if (!location.hash) history.replaceState(null, '', '#relatorios');
    return usar(pasta);
  }
  const u = await ultimaPasta();
  if (u?.pasta) return usar(u.pasta);
  portao(u?.handle);
});
iniciarAplicacao();
