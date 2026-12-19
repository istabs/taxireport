import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse } from '../vendor/smol-toml.js';
import { Memoria } from '../js/armazenamento.js';
import { Repositorio } from '../js/repositorio.js';
import { alertas, validos } from '../js/relatorios.js';
import { calcular, criarMensagem } from '../js/nucleo.js';
import { FROTA, gerar, mensagemExemplo } from '../js/exemplo.js';

const spec = parse(readFileSync(new URL('../formularios/turno.v1.toml', import.meta.url), 'utf8'));
const lerSpec = async (id, v) => { if (id !== 'turno' || v !== 1) throw new Error('não existe'); return spec; };
const valores = { taxi: '10', data: '2026-03-21', inicio: '08:00', fim: '17:30', tax0: 10353.45, tax1: 10463.4, km0: 30195, km1: 30316, gasoleo: 58.3, multibanco: 4.75 };
const msg = (n, v = {}, envio = {}) => { const x = { ...valores, ...v }; return criarMensagem(spec, x, calcular(spec, x, { percentagem: 60 }), { n, motorista: 'M01', motorista_nome: 'Ana', ...envio }); };
async function novo() {
  const arm = new Memoria(), repo = new Repositorio(arm, lerSpec);
  await repo.alterarFrota((f) => { f.taxi.push({ numero: '10' }); f.motorista.push({ codigo: 'M01', nome: 'Ana', percentagem: 60, ativo: true }); });
  return { arm, repo };
}
const importar = async (repo, t) => repo.acrescentar((await repo.analisar(t)).filter((i) => i.estado !== 'erro').map((i) => i.registo));

test('importa, grava só factos e não duplica', async () => {
  const { arm, repo } = await novo();
  const t = msg(1).texto;
  assert.deepEqual((await repo.analisar(`${t}\n${t}`)).map((i) => i.estado), ['aviso', 'duplicado']); // faltam litros
  assert.equal(await importar(repo, t), 1);
  const f = (await arm.ler('registos/2026-03/10.toml')).texto;
  assert.ok(!/^(valor|total|parte|estado|caminho) =/m.test(f), f);
  assert.equal(repo.registos[0].total, 2.92);
  assert.equal((await repo.analisar(t))[0].estado, 'duplicado');
  assert.equal(await importar(repo, t), 0);
});

test('correção do motorista substitui; anular e repor', async () => {
  const { repo } = await novo();
  const a = msg(1), b = msg(2, { km1: 30320 }, { corrige: { n: 1, ref: a.ref } });
  await importar(repo, b.texto + '\n' + a.texto);
  assert.deepEqual(validos(repo.registos).map((r) => r.n), [2]);
  assert.deepEqual(alertas(repo.registos), []);
  await repo.anular(`M01|2|${b.ref}`, 'engano');
  assert.deepEqual(validos(repo.registos).map((r) => r.n), [1]);
  await repo.anular(`M01|2|${b.ref}`, null);
  assert.deepEqual(validos(repo.registos).map((r) => r.n), [2]);
});

test('texto adulterado fica assinalado e não bloqueia o original', async () => {
  const { repo } = await novo();
  const t = msg(1).texto, mau = t.replace('4,75', '14,75');
  const [i] = await repo.analisar(mau);
  assert.ok(i.alterado && i.estado === 'aviso');
  await importar(repo, mau);
  assert.notEqual((await repo.analisar(t))[0].estado, 'duplicado');
});

test('motorista, táxi e formulário desconhecidos são recusados', async () => {
  const { repo } = await novo();
  const ts = [msg(1, {}, { motorista: 'M99' }).texto, msg(2, { taxi: '../x' }).texto, msg(3).texto.replace('TURNO v1', 'OUTRO v1')];
  for (const t of ts) assert.equal((await repo.analisar(t))[0].estado, 'erro', t);
});

test('ficheiro estragado é assinalado e nunca reescrito', async () => {
  const { arm, repo } = await novo();
  await arm.escrever('registos/2026-03/10.toml', 'isto não é = = toml');
  await repo.carregar();
  assert.equal(repo.erros.length, 1);
  await assert.rejects(importar(repo, msg(1).texto), /tem erros/);
  assert.equal((await arm.ler('registos/2026-03/10.toml')).texto, 'isto não é = = toml');
});

test('deteta alterações por fora', async () => {
  const { arm, repo } = await novo();
  assert.equal(await repo.mudou(), false);
  await arm.escrever('frota.toml', (await arm.ler('frota.toml')).texto);
  assert.equal(await repo.mudou(), true);
});

test('demonstração: dados coerentes, só com as anomalias previstas', async () => {
  const repo = new Repositorio(new Memoria(), lerSpec), g = gerar(spec);
  assert.equal(await repo.acrescentar(g.registos), g.registos.length);
  await repo.alterarFrota((f) => Object.assign(f, structuredClone(FROTA)));
  assert.deepEqual(new Set(alertas(repo.registos).map((a) => a.tipo)), new Set(['Total diferente', 'Em falta', 'Quilómetros', 'Taxímetro']));
  assert.ok(alertas(repo.registos).length <= 4);
  assert.equal((await repo.analisar(mensagemExemplo(spec)))[0].estado, 'novo');
});
