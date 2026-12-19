import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse } from '../vendor/smol-toml.js';
import * as N from '../js/nucleo.js';
import * as R from '../js/relatorios.js';

const spec = parse(readFileSync(new URL('../formularios/turno.v1.toml', import.meta.url), 'utf8'));
// Valores fictícios, com a estrutura do talão em papel.
const talao = { taxi: '10', data: '2026-03-21', inicio: '08:00', fim: '17:30', tax0: 10353.45, tax1: 10463.40,
  km0: 30195, km1: 30316, gasoleo: 58.3, litros: 38.2, creditos: null, multibanco: 4.75, outras: null, portagens: null, obs: null };
const ctx = { percentagem: 60 };
const envio = { n: 143, motorista: 'M03', motorista_nome: 'João (Zé) Conceição' };
const calc = N.calcular(spec, talao, ctx);
const ler = (texto) => N.extrairBlocos(texto).map((b) => ({ ...N.lerBloco(spec, b), bloco: b }));

test('cálculos batem com o talão em papel', () => {
  assert.deepEqual(calc, { valor: 109.95, parte: 65.97, km: 121, horas: 9.5, total: 2.92 });
});

test('números escritos à portuguesa', () => {
  const casos = [['10353,45', 10353.45], ['10.353,45', 10353.45], ['10353.45', 10353.45], ['4,7', 4.7], ['1.234', 1234], ['-0,36', -0.36],
    ['1,234', null], ['abc', null], ['1,2,3', null], ['12.34,5', null]];
  for (const [t, v] of casos) assert.equal(N.lerNumero(t), v, t);
  assert.equal(N.lerNumero('30.195', 0), 30195);
  assert.equal(N.lerNumero('75,5', 0), null);
});

test('fórmulas: precedência, meia-noite e erros', () => {
  assert.equal(N.avaliar('10 - 2 - 3 * 2', {}), 2);
  assert.equal(N.avaliar('-(1 + 2) * 2', {}), -6);
  assert.equal(N.avaliar('horas(a, b)', { a: '20:00', b: '04:30' }), 8.5);
  for (const f of ['1 +', 'x', 'constructor', 'toString(1)', '1 2', '(1']) assert.throws(() => N.avaliar(f, {}), f);
});

test('mensagem: ida e volta', () => {
  const m = N.criarMensagem(spec, { ...talao, obs: 'Pneu: trocado > ok - já' }, calc, { ...envio, corrige: { n: 142, ref: 'ABCD' } });
  const [r] = ler(m.texto);
  assert.deepEqual(r.erros, []);
  assert.ok(r.refOk);
  assert.deepEqual(r.valores, { ...talao, obs: 'Pneu: trocado > ok - já' });
  assert.deepEqual(r.envio, { n: 143, motorista: 'M03', motorista_nome: 'João (Zé) Conceição', corrige: { n: 142, ref: 'ABCD' } });
  assert.equal(r.declarados.total, 2.92);
});

test('extrai de conversas e emails', () => {
  const a = N.criarMensagem(spec, talao, calc, envio).texto;
  const b = N.criarMensagem(spec, { ...talao, obs: 'palavra '.repeat(20).trim() }, calc, { ...envio, n: 144 }).texto;
  const conversa = `[21/03/26, 18:02:11] Zé: \u200ETURNO v1 #143\n${a.split('\n').slice(1).join('\r\n')}\n[21/03/26, 18:05] Zé: boa noite\n21/03/26, 19:00 - Rui: ${b}\nok`;
  let rs = ler(conversa);
  assert.deepEqual(rs.map((r) => [r.envio.n, r.refOk, r.erros.length]), [[143, true, 0], [144, true, 0]]);
  // Email citado, com a linha longa partida.
  const email = b.replace(/(.{60}) /g, '$1\n').split('\n').map((l) => '> ' + l).join('\n');
  rs = ler(email);
  assert.deepEqual([rs[0].refOk, rs[0].erros, rs[0].valores.obs.length], [true, [], 159]);
});

test('deteta adulteração e truncagem', () => {
  const t = N.criarMensagem(spec, talao, calc, envio).texto;
  assert.equal(ler(t.replace('30316', '30326'))[0].refOk, false);
  const [c] = ler(t.split('\n').slice(0, 5).join('\n'));
  assert.equal(c.refOk, false);
  assert.match(c.erros[0], /incompleta/);
});

test('configuração ida e volta', () => {
  const c = { id: 'M03', nome: 'João', pct: 60, taxis: ['10'] };
  assert.deepEqual(N.lerConfig('https://x.pt/#c=' + N.codificarConfig(c)), c);
  assert.throws(() => N.lerConfig('lixo'));
});

const reg = (o) => R.recalcular(spec, { ...talao, ...envio, percentagem: 60, ref: 'AAAA', ...o });

test('alertas e correções', () => {
  const base = [
    reg({ n: 1, ref: 'A001' }),
    reg({ n: 2, ref: 'A002', data: '2026-03-22', km0: 30330, km1: 30400, tax0: 10463.40, tax1: 10500 }),
    reg({ n: 4, ref: 'A004', data: '2026-03-23', km0: 30400, km1: 30500, tax0: 10500, tax1: 10600, total_declarado: 1 }),
  ];
  let e = R.comEstado(base);
  assert.deepEqual(R.alertas(e).map((a) => a.tipo).sort(), ['Em falta', 'Quilómetros', 'Total diferente']);
  e = R.comEstado([...base, reg({ n: 3, ref: 'A003', corrige_n: 2, corrige_ref: 'A002', data: '2026-03-22', km0: 30316, km1: 30400, tax0: 10463.40, tax1: 10500 })]);
  assert.deepEqual(R.alertas(e).map((a) => a.tipo), ['Total diferente']);
  assert.equal(R.validos(e).length, 3);
});

test('turno que passa a meia-noite não se sobrepõe indevidamente', () => {
  const e = R.comEstado([
    reg({ n: 1, inicio: '20:00', fim: '04:00' }),
    reg({ n: 2, ref: 'B', data: '2026-03-22', inicio: '03:00', fim: '10:00', km0: 30316, tax0: 10463.40, km1: 30400, tax1: 10500 })]);
  assert.deepEqual(R.alertas(e).map((a) => a.tipo), ['Sobreposição']);
});

test('agregação', () => {
  const [g] = R.agrupar([reg({}), reg({ n: 144 })], 'taxi');
  assert.deepEqual([g.turnos, g.valor, g.km, g.total, g.eur_km], [2, 219.9, 242, 5.84, 0.91]);
});
