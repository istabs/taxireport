// Registos em memória -> estado, alertas e agregações. Sem DOM.
import { arredondar, calcular, escreverNumero } from './nucleo.js';

export const idDe = (r) => `${r.motorista}|${r.n}|${r.ref}`;

// Um registo deixa de contar se foi anulado pelo gestor ou corrigido pelo motorista.
export function comEstado(registos) {
  const corrigidos = new Set(registos.filter((r) => r.corrige_n && !r.anulado)
    .map((r) => `${r.motorista}|${r.corrige_n}|${r.corrige_ref}`));
  return registos.map((r) => ({
    ...r, estado: r.anulado ? 'anulado' : corrigidos.has(idDe(r)) ? 'corrigido' : 'valido',
  }));
}

export const validos = (registos) => registos.filter((r) => r.estado === 'valido');

export function recalcular(spec, r) {
  return { ...r, ...calcular(spec, r, { percentagem: r.percentagem }) };
}

const ordem = (r) => `${r.data} ${r.inicio}`;
export const porData = (a, b) => ordem(a).localeCompare(ordem(b)) || a.n - b.n;

const instante = (data, hora) => Date.parse(`${data}T${hora}:00Z`) / 60000;
const intervalo = (r) => {
  const a = instante(r.data, r.inicio);
  let b = instante(r.data, r.fim);
  if (b < a) b += 1440;
  return [a, b];
};

function grupos(lista, chave) {
  const m = new Map();
  for (const r of lista) { const k = r[chave]; if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
  return [...m].sort((a, b) => String(a[0]).localeCompare(String(b[0]), 'pt', { numeric: true }));
}

// Alertas sobre todos os registos; cada um indica a data a que respeita.
export function alertas(registos) {
  const res = [];
  const add = (data, tipo, texto) => res.push({ data, tipo, texto });
  const ok = validos(registos).sort(porData);

  for (const [taxi, rs] of grupos(ok, 'taxi')) {
    for (let i = 1; i < rs.length; i++) {
      const a = rs[i - 1], b = rs[i];
      const quem = `Táxi ${taxi}, ${b.data} ${b.inicio} (${b.motorista_nome})`;
      if (b.km0 !== a.km1) add(b.data, 'Quilómetros',
        `${quem}: começou com ${b.km0} km, mas o turno anterior acabou com ${a.km1} (diferença de ${b.km0 - a.km1} km).`);
      const d = arredondar(b.tax0 - a.tax1);
      if (d) add(b.data, 'Taxímetro',
        `${quem}: começou em ${escreverNumero(b.tax0)}, mas o turno anterior acabou em ${escreverNumero(a.tax1)} (diferença de ${escreverNumero(d)} €).`);
      if (intervalo(b)[0] < intervalo(a)[1]) add(b.data, 'Sobreposição',
        `${quem}: o turno sobrepõe-se ao de ${a.motorista_nome}, ${a.data} ${a.inicio}-${a.fim}.`);
    }
  }
  for (const [, rs] of grupos(registos, 'motorista')) {
    const porN = [...rs].sort((a, b) => a.n - b.n);
    for (let i = 1; i < porN.length; i++) {
      const a = porN[i - 1], b = porN[i];
      if (b.n === a.n) add(b.data, 'Número repetido', `${b.motorista_nome}: dois relatórios diferentes com o nº ${b.n}.`);
      else if (b.n > a.n + 1) {
        const de = a.n + 1, ate = b.n - 1;
        add(b.data, 'Em falta', `${b.motorista_nome}: ${de === ate ? `falta o relatório nº ${de}` : `faltam os relatórios nº ${de} a ${ate}`}.`);
      }
    }
  }
  for (const r of ok) if (typeof r.total_declarado === 'number' && r.total_declarado !== r.total)
    add(r.data, 'Total diferente', `Táxi ${r.taxi}, ${r.data} (${r.motorista_nome}): o motorista indicou ${escreverNumero(r.total_declarado)} €, o cálculo dá ${escreverNumero(r.total)} €.`);
  return res.sort((a, b) => b.data.localeCompare(a.data));
}

const SOMAS = ['valor', 'parte', 'km', 'horas', 'gasoleo', 'litros', 'creditos', 'multibanco', 'outras', 'portagens', 'total'];

export const COLUNAS = [
  ['turnos', 'Turnos', 0], ['valor', 'Valor dos turnos €', 2], ['parte', '% a entregar €', 2],
  ['km', 'Km', 0], ['horas', 'Horas', 1], ['eur_km', '€/km', 2], ['eur_h', '€/hora', 2],
  ['gasoleo', 'Gasóleo €', 2], ['litros', 'Gasóleo L', 2], ['l100', 'L/100 km', 1],
  ['creditos', 'Créditos €', 2], ['multibanco', 'Multibanco €', 2], ['outras', 'Outras €', 2],
  ['portagens', 'Portagens €', 2], ['total', 'Total a entregar €', 2],
];

export function somar(rs) {
  const s = { turnos: rs.length };
  for (const k of SOMAS) s[k] = arredondar(rs.reduce((t, r) => t + (r[k] ?? 0), 0));
  s.eur_km = s.km ? arredondar(s.valor / s.km) : null;
  s.eur_h = s.horas ? arredondar(s.valor / s.horas) : null;
  s.l100 = s.km && s.litros ? arredondar(s.litros / s.km * 100, 1) : null;
  return s;
}

export const agrupar = (rs, chave) => grupos(rs, chave).map(([k, g]) => ({ chave: k, ...somar(g), registos: g }));
