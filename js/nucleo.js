// Núcleo partilhado pelas duas páginas: números, fórmulas, formulário e mensagem.
// Sem DOM, para poder ser testado em Node.

// ---------- Números e datas ----------

export function arredondar(v, casas = 2) {
  const f = 10 ** casas;
  const r = Math.sign(v) * Math.round(Math.abs(v) * f + 1e-6) / f;
  return r === 0 ? 0 : r; // evita -0
}

// Aceita "10353,45", "10.353,45", "10353.45", "30.195". Devolve null se inválido.
export function lerNumero(texto, casas = 2) {
  let t = String(texto).replace(/[\s€]/g, '');
  const neg = t.startsWith('-');
  if (neg) t = t.slice(1);
  const milhares = /^\d{1,3}(\.\d{3})+(,\d+)?$/;
  if (milhares.test(t)) t = t.replaceAll('.', '');
  t = t.replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  if ((t.split('.')[1] ?? '').length > casas) return null;
  const n = Number(t);
  return neg && n ? -n : n;
}

export const escreverNumero = (v, casas = 2) => v.toFixed(casas).replace('.', ',');

export function dataValida(t) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) return false;
  const d = new Date(t + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === t;
}
export const horaValida = (t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);

export function hoje(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// ---------- Fórmulas (avaliador próprio, sem eval) ----------

const PREC = { or: 1, and: 2, '==': 3, '!=': 3, '<': 4, '>': 4, '<=': 4, '>=': 4, '+': 5, '-': 5, '*': 6, '/': 6 };
const minutos = (h) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3));
const FUNCOES = {
  // Se o fim for antes do início, o turno passou da meia-noite.
  horas(a, b) {
    if (!a || !b) return 0;
    const d = minutos(b) - minutos(a);
    return (d < 0 ? d + 1440 : d) / 60;
  },
};
const OPS = {
  or: (a, b) => a || b, and: (a, b) => a && b,
  '==': (a, b) => a === b, '!=': (a, b) => a !== b,
  '<': (a, b) => a < b, '>': (a, b) => a > b, '<=': (a, b) => a <= b, '>=': (a, b) => a >= b,
  '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => (b === 0 ? 0 : a / b),
};

export function avaliar(formula, valores) {
  const fichas = formula.match(/\d+(?:\.\d+)?|[A-Za-z_]\w*|==|!=|<=|>=|\S/g) ?? [];
  let i = 0;
  const erro = () => new Error(`Fórmula inválida: ${formula}`);
  const exigir = (f) => { if (fichas[i++] !== f) throw erro(); };
  function termo() {
    const f = fichas[i++];
    if (f === undefined) throw erro();
    if (f === '-') return -termo();
    if (f === '(') { const v = expr(1); exigir(')'); return v; }
    if (/^\d/.test(f)) return Number(f);
    if (!/^[A-Za-z_]/.test(f) || f in PREC) throw erro();
    if (fichas[i] === '(') {
      if (!Object.hasOwn(FUNCOES, f)) throw erro();
      i++;
      const args = [];
      while (fichas[i] !== ')') { args.push(expr(1)); if (fichas[i] === ',') i++; else break; }
      exigir(')');
      return FUNCOES[f](...args);
    }
    if (!Object.hasOwn(valores, f)) throw new Error(`"${f}" não existe (fórmula: ${formula})`);
    return valores[f] ?? 0;
  }
  function expr(min) {
    let esq = termo();
    while (Object.hasOwn(PREC, fichas[i] ?? '') && PREC[fichas[i]] >= min) {
      const op = fichas[i++];
      esq = OPS[op](esq, expr(PREC[op] + 1));
    }
    return esq;
  }
  const v = expr(1);
  if (i !== fichas.length) throw erro();
  return v;
}

// ---------- Formulário ----------

export const casasDe = (campo) => campo.casas ?? (campo.tipo === 'decimal' ? 2 : 0);
export const ehNumero = (campo) => campo.tipo === 'decimal' || campo.tipo === 'inteiro';
export const tituloDe = (campo) => campo.titulo ?? campo.rotulo;

// Texto -> valor. Devolve {valor, erro}. Campo vazio -> null.
export function lerCampo(campo, texto) {
  const t = String(texto ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
  if (!t) return { valor: null, erro: campo.obrigatorio ? 'Falta preencher' : null };
  if (ehNumero(campo)) {
    const n = lerNumero(t, casasDe(campo));
    if (n === null) return { valor: null, erro: campo.tipo === 'inteiro' ? 'Número inteiro inválido' : 'Número inválido' };
    if (n < 0) return { valor: null, erro: 'Não pode ser negativo' };
    return { valor: n, erro: null };
  }
  if (campo.tipo === 'data' && !dataValida(t)) return { valor: null, erro: 'Data inválida' };
  if (campo.tipo === 'hora' && !horaValida(t)) return { valor: null, erro: 'Hora inválida' };
  if (campo.max && t.length > campo.max) return { valor: null, erro: `Máximo ${campo.max} caracteres` };
  return { valor: t, erro: null };
}

export function calcular(spec, valores, contexto) {
  const v = { ...contexto };
  for (const c of spec.campo) v[c.chave] = valores[c.chave] ?? null;
  const res = {};
  for (const c of spec.calculado ?? []) res[c.chave] = v[c.chave] = arredondar(avaliar(c.formula, v), c.casas ?? 2);
  return res;
}

export function verificarRegras(spec, valores, calculados, contexto) {
  const v = { ...contexto, ...calculados };
  for (const c of spec.campo) v[c.chave] = valores[c.chave] ?? null;
  return (spec.regra ?? []).filter((r) => avaliar(r.quando, v)).map(({ nivel, mensagem }) => ({ nivel, mensagem }));
}

// ---------- Mensagem ----------

// CRC-16 sobre o texto sem espaços: quebras de linha do email não o alteram.
export function referencia(texto) {
  let crc = 0xffff;
  for (const b of new TextEncoder().encode(texto.normalize('NFC').replace(/\s/g, ''))) {
    crc ^= b << 8;
    for (let k = 0; k < 8; k++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function escreverValor(spec, chave, v) {
  if (v === null || v === undefined || v === '') return null;
  const c = spec.campo.find((x) => x.chave === chave) ?? spec.calculado?.find((x) => x.chave === chave);
  return typeof v === 'number' ? escreverNumero(v, c ? casasDe(c) : 2) : String(v);
}

// envio: {n, motorista, motorista_nome, corrige?: {n, ref}}
export function criarMensagem(spec, valores, calculados, envio) {
  const todos = { ...valores, ...calculados, ...envio };
  let cab = `${spec.id.toUpperCase()} v${spec.versao} #${envio.n}`;
  if (envio.corrige) cab += ` corrige #${envio.corrige.n}-${envio.corrige.ref}`;
  const linhas = [cab];
  for (const l of spec.linha) {
    let algum = false;
    const t = l.modelo.replace(/\{(\w+)\}/g, (_, k) => {
      const s = escreverValor(spec, k, todos[k]);
      if (s !== null) algum = true;
      return s ?? '-';
    });
    if (algum) linhas.push(`${l.etiqueta}: ${t}`);
  }
  const ref = referencia(linhas.join('\n'));
  return { texto: [...linhas, `Ref: ${ref}`].join('\n'), ref };
}

const CAB = /\b([A-Z]{3,20}) v(\d{1,4}) #(\d{1,7})(?: corrige #(\d{1,7})-([0-9A-F]{4}))?(?=\s|$)/;

// Encontra todos os relatórios num texto qualquer (conversa, export do WhatsApp, email).
export function extrairBlocos(texto) {
  const linhas = texto
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, '')
    .replace(/\u00A0|\u202F/g, ' ')
    .split(/\r\n|\r|\n/)
    .map((l) => l.replace(/^(\s*>)+ ?/, '').trim()); // citações de email
  const blocos = [];
  let atual = null;
  const fechar = (completo) => { if (atual) blocos.push({ ...atual, completo }); atual = null; };
  for (const l of linhas) {
    const m = l.match(CAB);
    // Dentro de um bloco, só um cabeçalho em início de mensagem abre outro.
    if (m && (!atual || !/^Obs:/.test(l))) {
      fechar(false);
      atual = {
        form: m[1].toLowerCase(), versao: Number(m[2]), n: Number(m[3]),
        corrige: m[4] ? { n: Number(m[4]), ref: m[5] } : null,
        linhas: [m[0]], ref: null,
      };
      continue;
    }
    if (!atual) continue;
    const r = l.match(/^Ref: ?([0-9A-F]{4})\b/);
    if (r) { atual.ref = r[1]; fechar(true); } else if (l) atual.linhas.push(l);
  }
  fechar(false);
  return blocos;
}

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Interpreta um bloco com a especificação respetiva.
// -> {valores, envio, declarados, erros[], refOk}
export function lerBloco(spec, bloco) {
  const erros = [];
  const brutos = {};
  const etiquetas = spec.linha.map((l) => l.etiqueta);
  const juntas = [];
  for (const l of bloco.linhas.slice(1)) {
    if (etiquetas.some((e) => l.startsWith(e + ':')) || !juntas.length) juntas.push(l);
    else juntas[juntas.length - 1] += ' ' + l; // linha partida pelo email
  }
  for (const l of juntas) {
    const def = spec.linha.find((d) => l.startsWith(d.etiqueta + ':'));
    if (!def) { erros.push(`Linha não reconhecida: "${l}"`); continue; }
    const chaves = [];
    const re = def.modelo.split(/(\{\w+\})/).map((p) => {
      const m = p.match(/^\{(\w+)\}$/);
      if (!m) return escRe(p).replace(/ /g, '\\s*');
      chaves.push(m[1]);
      return '(.*)';
    }).join('');
    const m = l.slice(def.etiqueta.length + 1).trim().match(new RegExp(`^${re}$`));
    if (!m) { erros.push(`Linha mal formada: "${l}"`); continue; }
    if (chaves.some((k) => Object.hasOwn(brutos, k))) { erros.push(`Linha repetida: "${l}"`); continue; }
    chaves.forEach((k, i) => { const t = m[i + 1].trim(); brutos[k] = t === '-' ? '' : t; });
  }
  const valores = {};
  for (const c of spec.campo) {
    const { valor, erro } = lerCampo(c, brutos[c.chave]);
    valores[c.chave] = valor;
    if (erro) erros.push(`${tituloDe(c)}: ${erro.toLowerCase()}`);
  }
  const declarados = {};
  for (const c of spec.calculado ?? []) if (brutos[c.chave]) declarados[c.chave] = lerNumero(brutos[c.chave], c.casas ?? 2);
  if (!bloco.completo) erros.unshift('Mensagem incompleta: falta a linha "Ref"');
  return {
    valores, declarados, erros,
    envio: { n: bloco.n, corrige: bloco.corrige, motorista: brutos.motorista ?? '', motorista_nome: brutos.motorista_nome ?? '' },
    refOk: bloco.completo && referencia(bloco.linhas.join('\n')) === bloco.ref,
  };
}

// ---------- Configuração do motorista (vai no fragmento do link) ----------

export function codificarConfig(cfg) {
  const bin = String.fromCharCode(...new TextEncoder().encode(JSON.stringify(cfg)));
  return btoa(bin).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

// Aceita o link completo ou só o código. Lança erro se for inválido.
export function lerConfig(texto) {
  const cod = texto.includes('c=') ? texto.split('c=').pop() : texto;
  let c;
  try {
    const bin = atob(cod.trim().replaceAll('-', '+').replaceAll('_', '/'));
    c = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (x) => x.charCodeAt(0))));
  } catch { throw new Error('Link de configuração inválido.'); }
  if (!c || typeof c.id !== 'string' || typeof c.nome !== 'string' || typeof c.pct !== 'number' || !Array.isArray(c.taxis))
    throw new Error('Link de configuração inválido.');
  return c;
}

// Campos de que uma fórmula depende, seguindo os calculados.
export function dependencias(spec, formula) {
  const res = new Set();
  for (const id of formula.match(/[A-Za-z_]\w*/g) ?? []) {
    if (spec.campo.some((c) => c.chave === id)) res.add(id);
    const calc = spec.calculado?.find((c) => c.chave === id);
    if (calc && calc.formula !== formula) for (const d of dependencias(spec, calc.formula)) res.add(d);
  }
  return res;
}
