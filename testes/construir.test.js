import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const raiz = path.join(import.meta.dirname, '..');
const construir = (dest) => execFileSync(process.execPath, [path.join(raiz, 'ferramentas/construir.js'), dest], { stdio: 'pipe' }).toString();

test('construção: versão igual nos dois lados, resumos certos, sem extras', (t) => {
  const tmp = mkdtempSync(path.join(tmpdir(), 'taxi-'));
  t.after(() => rmSync(tmp, { recursive: true }));
  const d = path.join(tmp, 'site');
  construir(d);
  const sw = readFileSync(path.join(d, 'sw.js'), 'utf8');
  const v = sw.match(/VERSAO = '([^']+)'/)[1];
  assert.match(v, /^\d+\.\d+\.\d+-[0-9a-f]{7}$/);
  assert.ok(readFileSync(path.join(d, 'js/versao.js'), 'utf8').includes(`'${v}'`));
  const fs = JSON.parse(sw.match(/FICHEIROS = (\{[\s\S]*?\n\})/)[1]);
  for (const [f, s] of Object.entries(fs)) assert.equal(createHash('sha256').update(readFileSync(path.join(d, f))).digest('hex'), s, f);
  for (const f of ['index.html', 'gestor.html', 'js/versao.js', 'formularios/turno.v1.toml', 'assets/icon-512.png']) assert.ok(fs[f], f);
  assert.ok(!existsSync(path.join(d, 'testes')) && !fs['sw.js']);
  assert.ok(construir(d).includes(v), 'o mesmo conteúdo dá a mesma versão');
});

test('construção: recusa apagar uma pasta alheia', (t) => {
  const tmp = mkdtempSync(path.join(tmpdir(), 'taxi-'));
  t.after(() => rmSync(tmp, { recursive: true }));
  writeFileSync(path.join(tmp, 'importante.txt'), 'x');
  assert.throws(() => construir(tmp));
  assert.ok(existsSync(path.join(tmp, 'importante.txt')));
});
