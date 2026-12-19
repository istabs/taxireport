import { parse } from '../vendor/smol-toml.js';

async function lerToml(nome) {
  const r = await fetch(`formularios/${nome}.toml`);
  if (!r.ok) throw new Error(`Formulário "${nome}" não encontrado.`);
  return parse(await r.text());
}
export const lerSpec = (id, versao) => lerToml(`${id}.v${versao}`);
export const lerSpecAtual = async () => lerToml((await lerToml('indice')).atual);
