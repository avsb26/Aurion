// Entende frases simples, sem IA: "gastei 30 no Uber", "mercado 85,90 ontem no dinheiro",
// "recebi 500 no Itaú", "50 no cartão Nubank em 3x", "João Pedro me pagou 100".
import { hoje, addDias } from './calc.js';

const sem = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const PALAVRAS = {
  alim: ['mercado', 'almoco', 'almocei', 'janta', 'jantar', 'lanche', 'ifood', 'padaria', 'comida', 'restaurante', 'pizza', 'acai', 'cafe'],
  uber: ['uber', '99', 'onibus', 'metro', 'corrida', 'taxi', 'transporte'],
  corte: ['barbeiro', 'cabelo', 'barba', 'corte'],
  hig: ['farmacia', 'remedio', 'higiene', 'shampoo', 'sabonete', 'desodorante'],
  limp: ['limpeza', 'detergente', 'sabao', 'desinfetante'],
  fut: ['futebol', 'bola', 'quadra', 'pelada'],
  nam: ['namorada', 'presente'],
  moto: ['moto', 'titan', 'gasolina', 'oleo', 'combustivel']
};

export function interpretar(texto, ctx) {
  const t = ' ' + sem(texto) + ' ';
  const r = { tipo: 'gasto', valor: null, categoriaId: null, forma: null, banco: null, data: hoje(), parcelas: 1, descricao: texto.trim(), origem: null, recebidoDe: null };
  const m = t.match(/(?:r\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)(?!\s*x)/);
  if (m) { let s = m[1]; s = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : (/\.\d{3}$/.test(s) ? s.replace(/\./g, '') : s); r.valor = parseFloat(s); }
  const px = t.match(/(\d{1,2})\s*x\b|em\s+(\d{1,2})\s*(?:vezes|parcelas)/);
  if (px) r.parcelas = parseInt(px[1] || px[2], 10);
  if (/\banteontem\b/.test(t)) r.data = addDias(hoje(), -2); else if (/\bontem\b/.test(t)) r.data = addDias(hoje(), -1);
  const dm = t.match(/\bdia\s+(\d{1,2})(?:\/(\d{1,2}))?/);
  if (dm) { const d = new Date(); const mes = dm[2] ? +dm[2] - 1 : d.getMonth(); const x = new Date(d.getFullYear(), mes, +dm[1]); if (x > d) x.setFullYear(x.getFullYear() - 1); r.data = x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); }
  if (/\bnubank\b|\bnu\b|\broxinho\b/.test(t)) r.banco = 'Nubank';
  if (/\bitau\b/.test(t)) r.banco = 'Itaú';
  if (/credito|\bcartao\b/.test(t) && !/debito/.test(t)) r.forma = 'Cartão de crédito';
  if (/debito/.test(t)) r.forma = 'Cartão de débito';
  if (/\bpix\b/.test(t)) r.forma = 'Pix';
  if (/dinheiro|especie/.test(t)) { r.forma = 'Dinheiro'; if (!r.banco) r.banco = 'Dinheiro'; }
  if (/boleto/.test(t)) r.forma = 'Boleto';
  if (/\bted\b|transferencia/.test(t)) r.forma = 'Transferência (TED)';

  // Alguém pagando o Arthur.
  for (const p of ctx.pessoas || []) {
    const n = sem(p.nome), primeiro = n.split(' ')[0];
    if ((t.includes(' ' + n + ' ') || t.includes(' ' + primeiro + ' ')) && /\bpagou\b|\bdevolveu\b|\bmandou\b|\bpassou\b/.test(t)) {
      r.tipo = 'entrada'; r.origem = 'Reembolso'; r.recebidoDe = p.id; r.banco = r.banco || 'Itaú'; r.descricao = p.nome + ' pagou';
      return r;
    }
  }
  if (/\brecebi\b|\bcaiu\b|\bentrou\b|\bganhei\b|\bentrada\b/.test(t)) {
    r.tipo = 'entrada';
    r.origem = /salario/.test(t) ? 'Salário' : /\bvale\b|adiantamento/.test(t) ? 'Salário' : /aluguel/.test(t) ? 'Aluguel' : /comissao|extra|bonus/.test(t) ? 'Renda extra' : 'Outra entrada';
    if (/\bvale\b|adiantamento/.test(t)) r.adiantamento = true;
    if (!r.banco) r.banco = 'Itaú';
    return r;
  }
  // Categoria: nome cadastrado primeiro, depois palavras conhecidas.
  const cats = ctx.categorias || [];
  let best = null;
  for (const c of cats) { const n = sem(c.nome).split(/[\s/()-]+/).filter((w) => w.length > 2); if (n.some((w) => t.includes(' ' + w))) { best = c; break; } }
  if (!best) for (const [id, ws] of Object.entries(PALAVRAS)) if (ws.some((w) => t.includes(' ' + w))) { best = cats.find((c) => c.id === id); if (best) break; }
  if (best) { r.categoriaId = best.id; if (!r.banco) r.banco = best.banco === 'Itaú' ? 'Itaú' : 'Nubank'; }
  if (!r.forma) r.forma = r.banco === 'Dinheiro' ? 'Dinheiro' : 'Pix';
  if (!r.banco) r.banco = 'Nubank';
  r.descricao = texto.replace(/^\s*(gastei|paguei|comprei)\s+/i, '').trim();
  return r;
}
