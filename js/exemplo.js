// Dados fictícios e determinísticos para a demonstração.
import { arredondar, calcular, criarMensagem, hoje } from './nucleo.js';

const NOMES = ['Ana Exemplo', 'Bruno Exemplo', 'Carla Exemplo', 'David Exemplo', 'Elsa Exemplo', 'Fábio Exemplo', 'Gil Exemplo',
  'Helena Exemplo', 'Ivo Exemplo', 'Joana Exemplo', 'Luís Exemplo', 'Marta Exemplo', 'Nuno Exemplo', 'Olga Exemplo'];
const TAXIS = ['12', '15', '18', '23', '27', '31', '36', '42', '47', '53', '58'];
const cod = (i) => 'M' + String(i + 1).padStart(2, '0');

export const FROTA = {
  geral: { whatsapp: '', email: '', endereco: '' },
  taxi: TAXIS.map((numero) => ({ numero })),
  motorista: NOMES.map((nome, i) => ({ codigo: cod(i), nome, percentagem: i % 5 === 4 ? 55 : 60, ativo: true })),
};

export function gerar(spec, dias = 45) {
  let s = 20261021;
  const al = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const registos = [], n = NOMES.map(() => 0);
  const carros = TAXIS.map((t) => ({ t, km: 40000 + Math.floor(al() * 90000), tax: arredondar(9000 + al() * 30000), dep: 0 }));
  const turno = (c, i, data, noite) => {
    const km0 = c.km, tax0 = c.tax;
    c.km += 90 + Math.floor(al() * 110);
    c.tax = arredondar(c.tax + (c.km - km0) * (0.8 + al() * 0.35));
    c.dep += c.km - km0;
    const r = {
      form: spec.id, versao: spec.versao, n: ++n[i], motorista: cod(i), motorista_nome: NOMES[i], percentagem: FROTA.motorista[i].percentagem,
      taxi: c.t, data, inicio: noite ? '19:00' : '08:00', fim: noite ? '03:30' : '17:30', tax0, tax1: c.tax, km0, km1: c.km,
      multibanco: arredondar((c.tax - tax0) * al() * 0.45),
    };
    if (c.dep > 380) { r.litros = arredondar(c.dep * 0.068); r.gasoleo = arredondar(r.litros * 1.62); c.dep = 0; }
    if (al() < 0.1) r.creditos = arredondar(8 + al() * 20);
    if (al() < 0.12) r.portagens = arredondar(1 + al() * 4);
    Object.assign(r, calcular(spec, r, { percentagem: r.percentagem }));
    r.total_declarado = r.total;
    r.ref = criarMensagem(spec, r, {}, r).ref;
    return r;
  };
  const base = new Date();
  for (let d = dias; d >= 1; d--) {
    const data = hoje(new Date(base.getFullYear(), base.getMonth(), base.getDate() - d));
    carros.forEach((c, j) => registos.push(turno(c, (j + d) % 11, data, false)));
    for (let k = 0; k < 3; k++) registos.push(turno(carros[(d * 3 + k) % 11], 11 + k, data, true));
  }
  // Anomalias, para mostrar os alertas
  const a = registos.length;
  registos[a - 9].total_declarado = arredondar(registos[a - 9].total_declarado + 10);
  registos.splice(a - 40, 1);
  return { registos, proximo: (codigo) => n[Number(codigo.slice(1)) - 1] + 1, seguinte: () => turno(carros[8], 0, hoje(), false) };
}

export function mensagemExemplo(spec) {
  const r = gerar(spec).seguinte();
  const calc = Object.fromEntries(spec.calculado.map((c) => [c.chave, r[c.chave]]));
  return `[18:02, ${hoje().split('-').reverse().join('/')}] ${r.motorista_nome}: ${criarMensagem(spec, r, calc, r).texto}`;
}
