// Prepara a pasta a publicar: node ferramentas/construir.js [destino]
// Copia a aplicação e carimba a versão. A versão inclui um resumo do conteúdo, por isso
// qualquer alteração publicada chega aos utilizadores sem ser preciso mudar números à mão.
import { createHash } from 'node:crypto';
import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

const raiz = path.join(import.meta.dirname, '..');
const destino = path.resolve(process.argv[2] ?? path.join(raiz, '_site'));
const INCLUIR = ['index.html', 'gestor.html', 'manifest.webmanifest', 'gestor.webmanifest', 'js', 'css', 'vendor', 'assets', 'formularios'];
const sha = (b) => createHash('sha256').update(b).digest('hex');

// Só apaga o destino se for uma construção anterior.
const existe = async (p) => stat(p).then(() => true, () => false);
if (await existe(destino) && (await readdir(destino)).length && !(await existe(path.join(destino, 'sw.js'))))
  throw new Error(`${destino} não está vazia e não parece uma construção anterior.`);
if ([raiz, ...INCLUIR.map((f) => path.join(raiz, f))].includes(destino) || raiz.startsWith(destino + path.sep))
  throw new Error('Destino inválido.');
await rm(destino, { recursive: true, force: true });
await mkdir(destino, { recursive: true });
for (const f of INCLUIR) await cp(path.join(raiz, f), path.join(destino, f), { recursive: true, filter: (o) => !path.basename(o).startsWith('.') });

const lista = (await readdir(destino, { recursive: true, withFileTypes: true })).filter((d) => d.isFile())
  .map((d) => path.relative(destino, path.join(d.parentPath, d.name)).split(path.sep).join('/')).sort();
const resumos = async () => Object.fromEntries(await Promise.all(lista.map(async (f) => [f, sha(await readFile(path.join(destino, f)))])));

function carimbar(texto, de, para) {
  if (texto.split(de).length !== 2) throw new Error(`Não encontrei "${de}" uma única vez.`);
  return texto.replace(de, () => para);
}
const sw = await readFile(path.join(raiz, 'sw.js'), 'utf8');
const { version } = JSON.parse(await readFile(path.join(raiz, 'package.json'), 'utf8'));
const versao = `${version}-${sha(JSON.stringify(await resumos()) + sw).slice(0, 7)}`;

const fv = path.join(destino, 'js/versao.js');
await writeFile(fv, carimbar(await readFile(fv, 'utf8'), "versao = 'dev'", `versao = '${versao}'`));
await writeFile(path.join(destino, 'sw.js'), carimbar(carimbar(sw, "VERSAO = 'dev'", `VERSAO = '${versao}'`),
  'FICHEIROS = {}', `FICHEIROS = ${JSON.stringify(await resumos(), null, 2)}`));
console.log(`Versão ${versao}: ${lista.length} ficheiros em ${destino}`);
