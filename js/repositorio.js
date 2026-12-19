// Dados do gestor em TOML:
//   frota.toml                     táxis, motoristas e contactos
//   registos/AAAA-MM/<taxi>.toml   turnos do mês
// Os registos guardam só factos; os totais são recalculados ao abrir.
import { parse, stringify } from '../vendor/smol-toml.js';
import { calcular, extrairBlocos, lerBloco, referencia, verificarRegras, ehNumero, casasDe, escreverNumero } from './nucleo.js';
import { comEstado, idDe, porData } from './relatorios.js';

export const idValido = (s) => /^[A-Za-z0-9-]{1,12}$/.test(s);
const FROTA_VAZIA = () => ({ geral: { whatsapp: '', email: '', endereco: '' }, taxi: [], motorista: [] });
const texto = (v) => (v instanceof Date ? v.toISOString() : v);

export class Repositorio {
  // lerSpec(id, versao) -> especificação do formulário, ou lança erro
  constructor(armazem, lerSpec) {
    this.armazem = armazem; this.lerSpecOrig = lerSpec; this.specs = new Map();
    this.frota = FROTA_VAZIA(); this.registos = []; this.erros = []; this.bloqueados = new Set(); this.versoes = new Map();
  }

  async spec(id, versao) {
    const k = `${id}.v${versao}`;
    if (!this.specs.has(k)) this.specs.set(k, await this.lerSpecOrig(id, versao));
    return this.specs.get(k);
  }

  async #ficheiros() {
    const res = [];
    for (const m of await this.armazem.listar('registos')) if (m.dir && /^\d{4}-\d{2}$/.test(m.nome))
      for (const f of await this.armazem.listar(`registos/${m.nome}`)) if (!f.dir && f.nome.endsWith('.toml')) res.push(`registos/${m.nome}/${f.nome}`);
    return res;
  }

  async carregar() {
    const erros = [], bloqueados = new Set(), versoes = new Map(), registos = [];
    let frota = FROTA_VAZIA();
    const falhou = (c, e) => { bloqueados.add(c); erros.push(`${c}: ${e.message.split('\n')[0]}`); };

    const f = await this.armazem.ler('frota.toml');
    if (f) {
      versoes.set('frota.toml', f.modificado);
      try {
        const t = parse(f.texto);
        frota = { geral: { ...frota.geral, ...t.geral }, taxi: t.taxi ?? [], motorista: t.motorista ?? [] };
        for (const x of frota.taxi) if (!idValido(x.numero ?? '')) throw new Error(`táxi com número inválido ("${x.numero}")`);
        for (const x of frota.motorista) if (!idValido(x.codigo ?? '') || !x.nome || typeof x.percentagem !== 'number')
          throw new Error(`motorista incompleto ("${x.codigo ?? x.nome}")`);
      } catch (e) { frota = FROTA_VAZIA(); falhou('frota.toml', e); }
    }
    const caminhos = await this.#ficheiros();
    const lidos = await Promise.all(caminhos.map((c) => this.armazem.ler(c)));
    for (const [i, caminho] of caminhos.entries()) {
      if (!lidos[i]) continue;
      versoes.set(caminho, lidos[i].modificado);
      try {
        const rs = [];
        for (const bruto of parse(lidos[i].texto).registo ?? []) rs.push(await this.#hidratar(bruto, caminho));
        registos.push(...rs);
      } catch (e) { falhou(caminho, e); }
    }
    Object.assign(this, { frota, erros, bloqueados, versoes, registos: comEstado(registos).sort(porData) });
  }

  async #hidratar(bruto, caminho) {
    const r = { ...bruto, caminho };
    const onde = `registo nº ${r.n} de ${r.motorista}`;
    if (!Number.isInteger(r.n) || !r.ref || !r.motorista || typeof r.percentagem !== 'number') throw new Error(`${onde} incompleto`);
    const spec = await this.spec(r.form, r.versao);
    for (const c of spec.campo) {
      let v = texto(r[c.chave]) ?? null;
      if (c.tipo === 'hora' && v) v = String(v).slice(0, 5);
      if (v !== null && (typeof v === 'number') !== ehNumero(c)) throw new Error(`${onde}: valor inválido em "${c.chave}"`);
      if (v === null && c.obrigatorio) throw new Error(`${onde}: falta "${c.chave}"`);
      r[c.chave] = v;
    }
    return { ...r, ...calcular(spec, r, { percentagem: r.percentagem }) };
  }

  // Houve alterações nos ficheiros desde a última leitura?
  async mudou() {
    const atuais = [...await this.#ficheiros()];
    if (await this.armazem.ler('frota.toml')) atuais.push('frota.toml');
    if (atuais.length !== this.versoes.size) return true;
    const m = await Promise.all(atuais.map((c) => this.armazem.ler(c)));
    return atuais.some((c, i) => m[i]?.modificado !== this.versoes.get(c));
  }

  #podeEscrever(caminho) {
    if (this.bloqueados.has(caminho)) throw new Error(`${caminho} tem erros. Corrija-o antes de gravar, para não perder dados.`);
  }

  // Relê sempre antes de alterar, para respeitar edições feitas por fora.
  async alterarFrota(fn) {
    await this.carregar();
    this.#podeEscrever('frota.toml');
    const f = structuredClone(this.frota);
    fn(f);
    const ord = (k) => (a, b) => a[k].localeCompare(b[k], 'pt', { numeric: true });
    f.taxi.sort(ord('numero')); f.motorista.sort(ord('codigo'));
    await this.armazem.escrever('frota.toml', '# Frota. Pode ser editado à mão.\n\n' + stringify(f));
    await this.carregar();
  }

  async #escreverRegistos(caminho, rs) {
    const linhas = [];
    for (const r of [...rs].sort(porData)) {
      const spec = await this.spec(r.form, r.versao);
      const calculados = new Set([...(spec.calculado ?? []).map((c) => c.chave), 'estado', 'caminho']);
      linhas.push(Object.fromEntries(Object.entries(r).filter(([k, v]) => v !== null && v !== undefined && v !== '' && !calculados.has(k))));
    }
    await this.armazem.escrever(caminho, stringify({ registo: linhas }));
  }

  // Grava registos novos, ignorando os já existentes. Devolve quantos gravou.
  async acrescentar(novos) {
    await this.carregar();
    const ids = new Set(this.registos.map(idDe)), porFicheiro = new Map();
    let n = 0;
    for (const r of novos) {
      if (ids.has(idDe(r))) continue;
      ids.add(idDe(r)); n++;
      const caminho = `registos/${r.data.slice(0, 7)}/${r.taxi}.toml`;
      this.#podeEscrever(caminho);
      if (!porFicheiro.has(caminho)) porFicheiro.set(caminho, this.registos.filter((x) => x.caminho === caminho));
      porFicheiro.get(caminho).push(r);
    }
    for (const [caminho, rs] of porFicheiro) await this.#escreverRegistos(caminho, rs);
    await this.carregar();
    return n;
  }

  async anular(id, motivo) { // motivo null = repor
    await this.carregar();
    const r = this.registos.find((x) => idDe(x) === id);
    if (!r) throw new Error('O registo já não existe.');
    this.#podeEscrever(r.caminho);
    r.anulado = motivo === null ? null : true;
    r.motivo = motivo;
    await this.#escreverRegistos(r.caminho, this.registos.filter((x) => x.caminho === r.caminho));
    await this.carregar();
  }

  // Analisa texto colado. -> [{estado: 'novo'|'aviso'|'duplicado'|'erro', notas, registo}]
  async analisar(entrada) {
    const ids = new Set(this.registos.map(idDe)), res = [];
    for (const b of extrairBlocos(entrada)) {
      let spec;
      try { spec = await this.spec(b.form, b.versao); }
      catch { res.push({ estado: 'erro', n: b.n, notas: [`Formulário desconhecido: ${b.form} v${b.versao}. Se é recente, atualize esta aplicação.`], registo: null }); continue; }
      const l = lerBloco(spec, b), notas = [...l.erros];
      const m = this.frota.motorista.find((x) => x.codigo === l.envio.motorista);
      if (!m) notas.push(`Motorista ${l.envio.motorista || '?'} não existe na frota`);
      if (l.valores.taxi && !this.frota.taxi.some((t) => t.numero === l.valores.taxi)) notas.push(`Táxi ${l.valores.taxi} não existe na frota`);
      const pct = m?.percentagem ?? 0;
      let estado = notas.length ? 'erro' : 'novo';
      let registo = {
        form: b.form, versao: b.versao, n: b.n,
        // Texto alterado: usa a referência real, para não ocupar o lugar da mensagem original.
        ref: l.refOk ? b.ref : referencia(b.linhas.join('\n')),
        motorista: l.envio.motorista, motorista_nome: m?.nome ?? l.envio.motorista_nome, percentagem: pct,
        ...(l.refOk ? {} : { alterado: true }),
        ...(b.corrige ? { corrige_n: b.corrige.n, corrige_ref: b.corrige.ref } : {}),
        ...l.valores,
        ...(typeof l.declarados.total === 'number' ? { total_declarado: l.declarados.total } : {}),
      };
      if (estado === 'novo') {
        const calc = calcular(spec, l.valores, { percentagem: pct });
        registo = { ...registo, ...calc };
        const regras = verificarRegras(spec, l.valores, calc, { percentagem: pct });
        notas.push(...regras.map((r) => r.mensagem));
        if (regras.some((r) => r.nivel === 'erro')) estado = 'erro';
        else {
          if (!l.refOk) notas.unshift('O texto foi alterado depois de criado (a referência não bate certo)');
          if (l.declarados.total !== undefined && l.declarados.total !== calc.total)
            notas.push(`O motorista indicou ${escreverNumero(l.declarados.total ?? NaN)} €; o cálculo dá ${escreverNumero(calc.total)} €`);
          if (b.corrige) notas.push(`Corrige o nº ${b.corrige.n}`);
          if (notas.length) estado = 'aviso';
        }
      }
      if (ids.has(idDe(registo))) { estado = 'duplicado'; notas.length = 0; } else if (estado !== 'erro') ids.add(idDe(registo));
      res.push({ estado, notas, registo, n: b.n, alterado: !l.refOk });
    }
    return res;
  }
}

// Folha "Turnos" do Excel: uma linha por turno válido.
export function folhaTurnos(spec, registos) {
  const tipo = (c) => (c.tipo === 'data' ? 'data' : ehNumero(c) || c.formula ? `n${c.formula ? c.casas ?? 2 : casasDe(c)}` : 'texto');
  const cols = [
    ['mes', 'Mês', 'texto'], ['n', 'Nº', 'n0'], ['motorista', 'Código', 'texto'], ['motorista_nome', 'Motorista', 'texto'],
    ...spec.campo.map((c) => [c.chave, (c.titulo ?? c.rotulo).replace(/ \(.*\)$/, ''), tipo(c)]),
    ['percentagem', 'Percentagem', 'n2'],
    ...(spec.calculado ?? []).map((c) => [c.chave, c.rotulo, tipo(c)]),
  ];
  return {
    nome: 'Turnos',
    colunas: cols.map(([, titulo, t]) => ({ titulo, tipo: t, ...(titulo === 'Motorista' ? { largura: 24 } : {}) })),
    linhas: registos.map((r) => cols.map(([k]) => (k === 'mes' ? r.data.slice(0, 7) : r[k]))),
  };
}
