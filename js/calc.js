// Contas do Aurion: datas, mês financeiro, faturas e parcelas.
// Funções puras (sem tela e sem banco de dados), fáceis de testar.

export const pad = (n) => String(n).padStart(2, '0');
export const iso = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
export const parseISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const hoje = () => iso(new Date());
export const addDias = (s, n) => { const d = parseISO(s); d.setDate(d.getDate() + n); return iso(d); };
export const br = (s) => s ? s.slice(8, 10) + '/' + s.slice(5, 7) : '';
export const brAno = (s) => s ? br(s) + '/' + s.slice(0, 4) : '';
export const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
export const MES_CURTO = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

export const brl = (v) => (v < 0 ? '-' : '') + 'R$ ' + Math.abs(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const r2 = (v) => Math.round((v || 0) * 100) / 100;
export const num = (t) => {
  if (typeof t === 'number') return t;
  let s = String(t || '').replace(/[R$\s]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const v = parseFloat(s);
  return isFinite(v) ? v : NaN;
};

// Páscoa (algoritmo de Meeus) para os feriados móveis.
function pascoa(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(y, mes - 1, dia);
}
const cacheFer = {};
export function feriados(y) {
  if (cacheFer[y]) return cacheFer[y];
  const fixos = ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25'].map((x) => y + '-' + x);
  const p = pascoa(y), rel = (n) => { const d = new Date(p); d.setDate(d.getDate() + n); return iso(d); };
  // Carnaval (seg e ter), Sexta-feira Santa e Corpus Christi: bancos fecham.
  const moveis = [rel(-48), rel(-47), rel(-2), rel(60)];
  return (cacheFer[y] = new Set(fixos.concat(moveis)));
}
// Dia útil: segunda a sábado (o sábado conta, decisão do Arthur), sem feriado.
export const diaUtilSalario = (s) => { const d = parseISO(s); return d.getDay() !== 0 && !feriados(d.getFullYear()).has(s); };
// Dia útil bancário: segunda a sexta, sem feriado (para vale e contas).
export const diaUtilBanco = (s) => { const d = parseISO(s); const w = d.getDay(); return w !== 0 && w !== 6 && !feriados(d.getFullYear()).has(s); };

// Data em que o salário cai: o N-ésimo dia útil do mês (padrão 5º, sábado conta).
export function dataSalario(ano, mes0, n = 5) {
  let cont = 0;
  for (let dia = 1; dia <= 31; dia++) {
    const d = new Date(ano, mes0, dia);
    if (d.getMonth() !== mes0) break;
    if (diaUtilSalario(iso(d)) && ++cont === n) return iso(d);
  }
  return iso(new Date(ano, mes0 + 1, 0));
}
// Uma data fixa do mês (vale dia 15, aluguel dia 5): se cair fora de dia útil, vai para o próximo.
export function proximoDiaUtil(ano, mes0, dia) {
  const ult = new Date(ano, mes0 + 1, 0).getDate();
  let s = iso(new Date(ano, mes0, Math.min(dia, ult)));
  while (!diaUtilBanco(s)) s = addDias(s, 1);
  return s;
}
export const diaDoMes = (ano, mes0, dia) => iso(new Date(ano, mes0, Math.min(dia, new Date(ano, mes0 + 1, 0).getDate())));

// Mês financeiro: começa no dia seguinte ao salário do mês e termina no dia do salário do mês seguinte.
// Ex.: Dezembro de 2026 = 06/12 a 07/01. A chave é "2026-12".
export function ciclo(chave, nUtil = 5) {
  const [y, m] = chave.split('-').map(Number);
  const ini = addDias(dataSalario(y, m - 1, nUtil), 1);
  const prox = new Date(y, m, 1);
  const fim = dataSalario(prox.getFullYear(), prox.getMonth(), nUtil);
  return { chave, ini, fim, nome: MESES[m - 1] + ' de ' + y, nomeCurto: MESES[m - 1], ano: y, mes0: m - 1, salario: fim };
}
export function chaveDoDia(s, nUtil = 5) {
  const d = parseISO(s);
  let y = d.getFullYear(), m = d.getMonth();
  const sal = dataSalario(y, m, nUtil);
  if (s <= sal) { m -= 1; if (m < 0) { m = 11; y -= 1; } }
  return y + '-' + pad(m + 1);
}
export const somaMes = (chave, n) => { const [y, m] = chave.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); };
// Em que mês financeiro um lançamento conta. O salário que cai no último dia do ciclo abre o ciclo seguinte.
export function chaveDoLanc(l, nUtil = 5) {
  const k = chaveDoDia(l.data, nUtil);
  if (l.tipo === 'entrada' && l.origem === 'Salário' && !l.adiantamento && l.data === ciclo(k, nUtil).fim) return somaMes(k, 1);
  return k;
}

// Cartão: fecha no último dia do mês do calendário, parcelas entram no dia 1, vence no dia de vencimento do mês seguinte.
// A fatura é identificada pelo mês de fechamento "AAAA-MM".
export const mesCal = (s) => s.slice(0, 7);
export const somaMesCal = somaMes;
export function vencFatura(mesFech, diaVenc = 8) {
  const [y, m] = mesFech.split('-').map(Number);
  return diaDoMes(y, m, diaVenc); // m (1-12) como índice 0-11 = mês seguinte
}
// Parcelas de uma compra no crédito: [{fatura:'AAAA-MM', n, de, valor}]
export function parcelas(l) {
  const n = Math.max(1, Math.floor(l.parcelas || 1));
  const total = r2(l.valor);
  const base = Math.floor((total / n) * 100) / 100;
  const out = [];
  for (let i = 0; i < n; i++) {
    const valor = i === n - 1 ? r2(total - base * (n - 1)) : base;
    out.push({ fatura: somaMes(mesCal(l.data), i), n: i + 1, de: n, valor });
  }
  return out;
}
// Data em que cada parcela "aparece": a 1ª na data da compra, as outras no dia 1 do mês da fatura.
export const dataParcela = (l, p) => (p.n === 1 ? l.data : p.fatura + '-01');

// Contas mensais: vencimento num mês financeiro. Vencimentos de dias depois do salário caem no mês do calendário do início;
// os de dias até o salário, no mês seguinte. Ex.: dia 10 no ciclo 06/12 a 07/01 = 10/12; dia 6 = 06/01? Não: 06/12 já passou do início.
export function vencNoCiclo(dia, c) {
  const [y, m] = [c.ano, c.mes0];
  const a = diaDoMes(y, m, dia);
  if (a >= c.ini && a <= c.fim) return a;
  const b = diaDoMes(y, m + 1, dia);
  if (b >= c.ini && b <= c.fim) return b;
  return a < c.ini ? b : a;
}
export const diasEntre = (a, b) => Math.round((parseISO(b) - parseISO(a)) / 86400000);
