// Aurion: tela e regras do app. Tudo em português.
import * as C from './calc.js';
import { iniciar, configurado } from './db.js';
import { CORES, sementes } from './sementes.js';
import { interpretar } from './frase.js';

const { brl, br, r2, num } = C;
const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const COLS = ['categorias', 'lancamentos', 'contas', 'pagamentos', 'cartoes', 'pessoas', 'dividas', 'quitacoes', 'cofres', 'movimentos', 'transferencias', 'coberturas', 'config'];
export const FORMAS = ['Pix', 'Cartão de crédito', 'Cartão de débito', 'Dinheiro', 'Transferência (TED)', 'Boleto'];
const ORIGENS = ['Salário', 'Aluguel', 'Renda extra', 'Reembolso', 'Outra entrada'];

let db = null, user = null, cancelar = [];
const S = Object.fromEntries(COLS.map((c) => [c, []]));
const ui = { aba: 'painel', perModo: 'mes', chave: C.chaveDoDia(C.hoje()), de: '', ate: '', ordem: 'desc', editando: null, carregou: false, ocultar: false };
try { Object.assign(ui, JSON.parse(localStorage.getItem('aurion-ui') || '{}'), { editando: null, carregou: false }); } catch { }
const lembrarUi = () => { try { localStorage.setItem('aurion-ui', JSON.stringify({ aba: ui.aba, perModo: ui.perModo, ordem: ui.ordem })); } catch { } };

// ---------- Acesso aos dados ----------
const add = (col, obj) => db.novo(user.uid, col, obj);
const put = (col, id, obj) => db.gravar(user.uid, col, id, obj);
const del = (col, id) => db.apagar(user.uid, col, id);
const cfg = () => {
  const g = S.config.find((c) => c.id === 'geral') || {};
  return {
    nUtil: g.nUtil || 5,
    bancos: g.bancos && g.bancos.length ? g.bancos : ['Nubank', 'Itaú', 'Dinheiro'],
    formas: g.formas && g.formas.length ? g.formas : FORMAS,
    salario: { valor: 0, banco: 'Itaú', ...(g.salario || {}) },
    vale: { valor: 0, dia: 15, banco: 'Itaú', ...(g.vale || {}) },
    aluguel: { valor: 0, dia: 5, banco: 'Itaú', pagador: '', ...(g.aluguel || {}) },
    metas: { sal: 0, alu: 0, ext: 0, ...(g.metas || {}) },
    inicio: g.inicio || ''
  };
};
const catDe = (id) => S.categorias.find((c) => c.id === id);
const pessoaDe = (id) => S.pessoas.find((p) => p.id === id);
const cartaoDe = (id) => S.cartoes.find((c) => c.id === id);
const cartaoDoBanco = (b) => S.cartoes.find((c) => c.banco === b);
const fmt = (v) => (ui.ocultar ? 'R$ •••' : brl(v));
const catsOrd = () => S.categorias.slice().sort((a, b) => (a.banco || '').localeCompare(b.banco || '') || (a.ordem ?? 99) - (b.ordem ?? 99) || a.nome.localeCompare(b.nome));

// ---------- Período ----------
function periodo() {
  const n = cfg().nUtil;
  if (ui.perModo === 'pers' && ui.de && ui.ate && ui.de <= ui.ate) {
    const chaves = []; let k = C.chaveDoDia(ui.de, n); const kf = C.chaveDoDia(ui.ate, n);
    while (k <= kf && chaves.length < 60) { chaves.push(k); k = C.somaMes(k, 1); }
    return { ini: ui.de, fim: ui.ate, chaves, nome: C.brAno(ui.de) + ' a ' + C.brAno(ui.ate), um: chaves.length === 1 ? C.ciclo(chaves[0], n) : null };
  }
  let chaves = [ui.chave];
  if (ui.perModo === 'tri') chaves = [C.somaMes(ui.chave, -2), C.somaMes(ui.chave, -1), ui.chave];
  if (ui.perModo === 'ano') { const y = ui.chave.slice(0, 4); chaves = Array.from({ length: 12 }, (_, i) => y + '-' + C.pad(i + 1)); }
  const a = C.ciclo(chaves[0], n), b = C.ciclo(chaves[chaves.length - 1], n);
  const nome = ui.perModo === 'mes' ? a.nome : ui.perModo === 'ano' ? 'Ano de ' + a.ano : a.nomeCurto + ' a ' + b.nome;
  return { ini: a.ini, fim: b.fim, chaves, nome, um: chaves.length === 1 ? a : null };
}
const naChave = (per, k) => per.chaves.includes(k);
const noPer = (per, data) => data >= per.ini && data <= per.fim;

// ---------- Contas do dinheiro ----------
// Sua parte numa compra (se parte foi para outra pessoa, ela vira a receber).
const parteMinha = (l) => r2(l.valor - (l.paraQuem ? (l.parteOutro ?? l.valor) : 0));
const ehCredito = (l) => l.forma === 'Cartão de crédito';
const ehParcelado = (l) => ehCredito(l) && (l.parcelas || 1) > 1;
// Tudo o que é saída sua, já com data e categoria. Parcelados viram uma saída por parcela.
function saidas() {
  const out = [];
  for (const l of S.lancamentos) {
    if (l.tipo !== 'gasto') continue;
    const minha = parteMinha(l);
    if (minha <= 0) continue;
    if (ehParcelado(l)) {
      const prop = minha / l.valor;
      for (const p of C.parcelas(l)) out.push({ l, data: C.dataParcela(l, p), valor: r2(p.valor * prop), catId: null, parcela: p.n + '/' + p.de, banco: l.banco });
    } else out.push({ l, data: l.data, valor: minha, catId: l.categoriaId, banco: l.banco });
  }
  return out;
}
const entradas = () => S.lancamentos.filter((l) => l.tipo === 'entrada');
const chaveL = (l) => C.chaveDoLanc(l, cfg().nUtil);
const chaveD = (d) => C.chaveDoDia(d, cfg().nUtil);
const pago = (tipo, ref, chave) => S.pagamentos.find((p) => p.tipo === tipo && p.ref === ref && p.chave === chave);
const coberto = (catId, chaves) => S.coberturas.filter((c) => c.categoriaId === catId && chaves.includes(c.chave)).reduce((a, c) => a + c.valor, 0);
const saldoCofre = (id) => r2(S.movimentos.filter((m) => m.cofreId === id).reduce((a, m) => a + m.valor, 0));

function resumoCategorias(per) {
  const sai = saidas().filter((s) => naChave(per, chaveD(s.data)));
  const porCat = {};
  sai.forEach((s) => { if (s.catId) porCat[s.catId] = (porCat[s.catId] || 0) + s.valor; });
  const n = per.chaves.length;
  return catsOrd().map((c) => {
    const orc = r2((c.orcamento || 0) * n + coberto(c.id, per.chaves));
    const gasto = r2(porCat[c.id] || 0);
    return { c, orc, gasto, disp: r2(orc - gasto), uso: orc > 0 ? Math.round((gasto / orc) * 100) : (gasto > 0 ? 100 : 0) };
  });
}

// Contas a pagar com vencimento entre duas datas: contas mensais (por mês do calendário) e faturas dos cartões.
// O pagamento de uma conta fica guardado pelo mês do vencimento ("AAAA-MM"); o de uma fatura, pelo mês em que ela fecha.
function contasEntre(ini, fim) {
  const out = [], comeco = cfg().inicio || '';
  const meses = []; for (let m = C.somaMes(C.mesCal(ini), -1); m <= C.mesCal(fim); m = C.somaMes(m, 1)) meses.push(m);
  for (const m of meses) {
    for (const k of S.contas) {
      const de = k.inicio || comeco;
      if (de && m < de) continue;
      let titulo = k.nome;
      if (k.totalParcelas) {
        const idx = (k.parcelaInicial || 1) + mesesEntre(k.inicio || m, m);
        if (idx > k.totalParcelas || idx < 1) continue;
        titulo += ' ' + idx + '/' + k.totalParcelas;
      }
      const venc = C.diaDoMes(+m.slice(0, 4), +m.slice(5) - 1, k.dia || 1);
      if (venc < ini || venc > fim) continue;
      const pg = pago('conta', k.id, m);
      out.push({ tipo: 'conta', ref: k.id, chave: m, nome: titulo, valor: pg ? pg.valor : (k.valor || 0), venc, banco: k.banco || 'Itaú', pg, conta: k, variavel: !!k.variavel });
    }
    for (const cart of S.cartoes) {
      const venc = C.vencFatura(m, cart.diaVenc || 8);
      if (venc < ini || venc > fim) continue;
      const pg = pago('fatura', cart.id, m);
      const valor = pg ? pg.valor : totalFatura(cart.id, m);
      if (!pg && valor <= 0) continue;
      out.push({ tipo: 'fatura', ref: cart.id, chave: m, nome: 'Fatura ' + cart.nome + ' (' + C.MES_CURTO[+m.slice(5) - 1] + ')', valor, venc, banco: cart.pagaPor || 'Itaú', pg, cartao: cart });
    }
  }
  return out.sort((a, b) => a.venc.localeCompare(b.venc));
}
const contasDoPer = (per) => contasEntre(per.ini, per.fim);
const mesesEntre = (a, b) => { const [y1, m1] = a.split('-').map(Number), [y2, m2] = b.split('-').map(Number); return (y2 - y1) * 12 + (m2 - m1); };
function itensFatura(cartId, mes) {
  const out = [];
  for (const l of S.lancamentos) {
    if (l.tipo !== 'gasto' || !ehCredito(l) || l.cartaoId !== cartId) continue;
    for (const p of C.parcelas(l)) if (p.fatura === mes) out.push({ l, p });
  }
  return out.sort((a, b) => a.l.data.localeCompare(b.l.data));
}
const totalFatura = (cartId, mes) => r2(itensFatura(cartId, mes).reduce((a, x) => a + x.p.valor, 0));
function limiteUsado(cartId) {
  let t = 0;
  for (const l of S.lancamentos) {
    if (l.tipo !== 'gasto' || !ehCredito(l) || l.cartaoId !== cartId) continue;
    for (const p of C.parcelas(l)) if (!pago('fatura', cartId, p.fatura)) t += p.valor;
  }
  return r2(t);
}

// Entradas previstas do mês financeiro: salário, vale e aluguel.
function previstas(chave) {
  const g = cfg(), c = C.ciclo(chave, g.nUtil);
  if (g.inicio && chave < g.inicio) return [];
  const out = [];
  const sal = C.addDias(c.ini, -1);
  out.push({ ref: 'salario', nome: 'Salário', data: sal, valor: g.salario.valor, banco: g.salario.banco, origem: 'Salário' });
  out.push({ ref: 'vale', nome: 'Vale (adiantamento)', data: C.proximoDiaUtil(c.ano, c.mes0, g.vale.dia || 15), valor: g.vale.valor, banco: g.vale.banco, origem: 'Salário', adiantamento: true });
  out.push({ ref: 'aluguel', nome: 'Aluguel' + (g.aluguel.pagador ? ' (' + g.aluguel.pagador + ')' : ''), data: C.vencNoCiclo(g.aluguel.dia || 5, c), valor: g.aluguel.valor, banco: g.aluguel.banco, origem: 'Aluguel' });
  const h = C.hoje();
  return out.filter((e) => e.valor > 0).map((e) => { const pg = pago('previsto', e.ref, chave); return { ...e, chave, pg, status: pg ? 'recebido' : e.data < h ? 'atrasado' : e.data === h ? 'hoje' : 'pendente' }; });
}

// A receber por pessoa.
function aReceber() {
  return S.pessoas.map((p) => {
    const itens = [];
    S.dividas.filter((d) => d.pessoaId === p.id).forEach((d) => itens.push({ desc: d.descricao || 'Valor emprestado', data: d.data, valor: d.valor, divId: d.id }));
    S.lancamentos.filter((l) => l.tipo === 'gasto' && l.paraQuem === p.id).forEach((l) => {
      const parte = l.parteOutro ?? l.valor;
      if (ehParcelado(l)) { const prop = parte / l.valor; C.parcelas(l).forEach((x) => itens.push({ desc: (l.descricao || 'Compra no cartão') + ' ' + x.n + '/' + x.de, data: C.vencFatura(x.fatura, (cartaoDe(l.cartaoId) || {}).diaVenc || 8), valor: r2(x.valor * prop) })); }
      else itens.push({ desc: l.descricao || 'Compra', data: ehCredito(l) ? C.vencFatura(C.mesCal(l.data), (cartaoDe(l.cartaoId) || {}).diaVenc || 8) : l.data, valor: parte });
    });
    const total = r2(itens.reduce((a, i) => a + i.valor, 0));
    const recebido = r2(S.lancamentos.filter((l) => l.tipo === 'entrada' && l.recebidoDe === p.id).reduce((a, l) => a + l.valor, 0));
    const quitado = r2(S.quitacoes.filter((q) => q.pessoaId === p.id).reduce((a, q) => a + (q.valor || 0), 0));
    const falta = r2(total - recebido - quitado);
    const h = C.hoje();
    const vencido = r2(Math.max(0, itens.filter((i) => i.data <= h).reduce((a, i) => a + i.valor, 0) - recebido - quitado));
    const ultimaQuit = S.quitacoes.filter((q) => q.pessoaId === p.id).sort((a, b) => b.data.localeCompare(a.data))[0];
    return { p, itens, total, recebido, quitado, falta, vencido, ultimaQuit };
  });
}

// ---------- Tela: estrutura ----------
const ABAS = [['painel', 'Painel'], ['lancamentos', 'Lançamentos'], ['quadro', 'Quadro de contas'], ['cartoes', 'Cartões e faturas'], ['receber', 'A receber'], ['cofres', 'Cofres e metas'], ['dados', 'Dados'], ['cadastros', 'Cadastros'], ['admin', 'Administração']];
const LOGO = '<svg width="34" height="34" viewBox="0 0 36 36" aria-hidden="true"><rect width="36" height="36" rx="9" fill="#000"/><path d="M7 26 C 13 25, 18 21, 24 13" fill="none" stroke="#C6F432" stroke-opacity="0.55" stroke-width="2.5" stroke-linecap="round"/><circle cx="25.5" cy="11.5" r="4" fill="#C6F432"/></svg>';
const opts = (arr, sel) => arr.map((o) => { const [v, t] = Array.isArray(o) ? o : [o, o]; return '<option value="' + esc(v) + '"' + (v === sel ? ' selected' : '') + '>' + esc(t) + '</option>'; }).join('');
const setOpts = (el, arr, vazio) => { if (!el) return; const v = el.value; el.innerHTML = (vazio ? '<option value="">' + esc(vazio) + '</option>' : '') + opts(arr); if ([...el.options].some((o) => o.value === v)) el.value = v; };
const msg = (id, t, ok = true) => { const e = $(id); if (e) { e.textContent = t; e.className = 'msg ' + (ok ? 'lime' : 'warn'); } };
const card = (inner, cls = '') => '<section class="card ' + cls + '">' + inner + '</section>';

function telaLogin(erro = '') {
  $('raiz').innerHTML = '<div class="login">' +
    '<div class="logo" style="margin-bottom:28px">' + LOGO + '<span>Aurion</span></div>' +
    (configurado ? '' : '<div class="alert">Modo de teste: funciona igual, mas guarda só neste navegador.</div>') +
    card('<h1 style="margin-bottom:8px">Entrar</h1><p class="mut">Use sua conta Google. Seus lançamentos ficam guardados na nuvem e só você vê.</p>' +
      '<button class="pri" id="bGoogle" style="width:100%;margin-top:12px">Entrar com Google</button><div id="lMsg" class="msg"></div>') + '</div>';
  if (erro) msg('lMsg', erro, false);
  const traduz = (e) => { const c = (e && e.code) || ''; return c.includes('popup-closed') || c.includes('cancelled-popup') ? 'A janela do Google foi fechada antes de terminar. Tente de novo.' : c.includes('unauthorized-domain') ? 'Este endereço ainda não está liberado no Firebase (Authentication > Configurações > Domínios autorizados).' : c.includes('operation-not-allowed') ? 'O login com Google ainda não está ativado no Firebase (Authentication > Método de login > Google).' : c.includes('network') ? 'Sem internet agora. O Aurion precisa estar online.' : 'Não deu certo: ' + (e.message || c); };
  $('bGoogle').onclick = async () => { msg('lMsg', 'Abrindo o Google…'); try { await db.entrarGoogle(); } catch (x) { msg('lMsg', traduz(x), false); } };
  db.voltaDoGoogle().catch((x) => msg('lMsg', traduz(x), false));
}

function montarApp() {
  const nav = ABAS.map(([k, n]) => '<button class="nv" data-aba="' + k + '">' + n + '</button>').join('');
  $('raiz').innerHTML = '<div class="app">' +
    '<nav class="side" aria-label="Menu principal"><div class="logo">' + LOGO + '<span>Aurion</span></div><div>' + nav + '</div>' +
    '<div style="margin-top:auto" class="sm mut"><div id="quem"></div><button class="lnk" id="bSair">Sair</button></div></nav>' +
    '<main><div class="top"><div><h1 id="titulo"></h1><div class="sm mut" id="subtitulo"></div></div>' +
    '<div class="per" id="per"><button class="mini" id="pAnt" aria-label="Período anterior">◀</button><select id="pModo" aria-label="Tipo de período">' + opts([['mes', 'Mês financeiro'], ['tri', 'Trimestre'], ['ano', 'Ano'], ['pers', 'De / até']]) + '</select>' +
    '<input type="date" id="pDe" aria-label="De" class="hide"><input type="date" id="pAte" aria-label="Até" class="hide">' +
    '<button class="mini" id="pProx" aria-label="Próximo período">▶</button><button class="mini" id="pHoje">Hoje</button><button class="mini" id="bOcultar" aria-label="Esconder valores">👁</button></div></div>' +
    '<div id="avisoTeste"></div>' +
    ABAS.map(([k]) => '<div id="v-' + k + '" class="hide"></div>').join('') + '</main></div>' +
    '<nav class="tabs" aria-label="Menu">' + ABAS.map(([k, n]) => '<button data-aba="' + k + '">' + n.replace(' de contas', '').replace(' e faturas', '').replace(' e metas', '') + '</button>').join('') + '</nav>' +
    '<button class="pri fab" id="fab">+ Lançar</button><div id="dlg"></div>';
  document.querySelectorAll('[data-aba]').forEach((b) => (b.onclick = () => irPara(b.dataset.aba)));
  mostrarAdmin();
  $('bSair').onclick = () => db.sair();
  $('fab').onclick = () => { irPara('lancamentos'); setTimeout(() => $('fValor')?.focus(), 50); };
  $('pModo').value = ui.perModo;
  $('pModo').onchange = () => { ui.perModo = $('pModo').value; if (ui.perModo === 'pers' && !ui.de) { const p = C.ciclo(ui.chave, cfg().nUtil); ui.de = p.ini; ui.ate = p.fim; } lembrarUi(); atualizar(); };
  const passo = () => (ui.perModo === 'ano' ? 12 : ui.perModo === 'tri' ? 3 : 1);
  $('pAnt').onclick = () => { ui.chave = C.somaMes(ui.chave, -passo()); atualizar(); };
  $('pProx').onclick = () => { ui.chave = C.somaMes(ui.chave, passo()); atualizar(); };
  $('pHoje').onclick = () => { ui.chave = chaveD(C.hoje()); if (ui.perModo === 'pers') ui.perModo = 'mes'; $('pModo').value = ui.perModo; atualizar(); };
  $('pDe').onchange = () => { ui.de = $('pDe').value; atualizar(); };
  $('pAte').onchange = () => { ui.ate = $('pAte').value; atualizar(); };
  $('bOcultar').onclick = () => { ui.ocultar = !ui.ocultar; atualizar(); };
  $('quem').textContent = user.email;
  if (db.modo === 'teste') $('avisoTeste').innerHTML = '<div class="alert">Modo de teste: o que você lança fica só neste navegador. Quando o Firebase for ligado, seus dados passam a ficar na nuvem, com login.</div>';
  for (const [k] of ABAS) { try { montar[k](); } catch (e) { console.error('montar', k, e); } }
  irPara(ui.aba);
}
function mostrarAdmin() { document.querySelectorAll('[data-aba=admin]').forEach((b) => b.classList.toggle('hide', !ui.admin)); }
function irPara(aba) {
  ui.aba = ABAS.some(([k]) => k === aba) && (aba !== 'admin' || ui.admin) ? aba : 'painel'; lembrarUi();
  for (const [k] of ABAS) $('v-' + k).classList.toggle('hide', k !== ui.aba);
  document.querySelectorAll('[data-aba]').forEach((b) => b.setAttribute('aria-current', b.dataset.aba === ui.aba ? 'page' : 'false'));
  document.querySelector('.tabs [aria-current=page]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  atualizar();
  window.scrollTo(0, 0);
}
let agendado = false;
function atualizar() {
  if (agendado) return; agendado = true;
  requestAnimationFrame(() => {
    agendado = false;
    if (!$('titulo')) return;
    const per = periodo();
    $('titulo').textContent = ABAS.find(([k]) => k === ui.aba)[1];
    const c = per.um;
    const h = C.hoje();
    let sub = per.nome;
    if (c) { sub += ' · ' + br(c.ini) + ' a ' + br(c.fim); if (h >= c.ini && h <= c.fim) { const d = C.diasEntre(h, c.fim); sub += ' · ' + (d === 0 ? 'salário hoje' : 'faltam ' + d + (d === 1 ? ' dia' : ' dias') + ' para o salário'); } }
    $('subtitulo').textContent = sub;
    $('pDe').classList.toggle('hide', ui.perModo !== 'pers'); $('pAte').classList.toggle('hide', ui.perModo !== 'pers');
    $('pAnt').classList.toggle('hide', ui.perModo === 'pers'); $('pProx').classList.toggle('hide', ui.perModo === 'pers');
    if (ui.perModo === 'pers') { $('pDe').value = ui.de; $('pAte').value = ui.ate; }
    $('fab').classList.toggle('hide', ui.aba === 'lancamentos');
    try { atual[ui.aba](per); } catch (e) { console.error(e); $('v-' + ui.aba).insertAdjacentHTML('afterbegin', '<div class="alert r">Algo deu errado ao mostrar esta aba: ' + esc(e.message) + '</div>'); }
  });
}
const montar = {}, atual = {};

// ---------- Painel ----------
montar.painel = () => {
  $('v-painel').innerHTML =
    '<div id="pnComecar"></div><div id="pnAlertas"></div>' +
    '<div class="grid g4" id="pnKpis" style="margin-bottom:16px"></div>' +
    '<div class="grid g2">' +
    card('<h2>Categorias do Nubank</h2><p class="sm mut">Orçado x gasto no período. Estourou, fica negativo.</p><div class="scroll"><table class="stack" id="pnNu"></table></div><div id="pnCobrir"></div>') +
    '<div class="grid">' + card('<h2>Quadro de contas</h2><div id="pnQuadro"></div><button class="lnk" data-aba="quadro" id="pnVerQuadro">Ver quadro completo</button>') +
    card('<h2>A transferir do Nubank para o Itaú</h2><div id="pnTransf"></div>') + '</div>' +
    card('<h2>Categorias do Itaú</h2><p class="sm mut">Contas fixas do mês.</p><div class="scroll"><table class="stack" id="pnIt"></table></div>') +
    card('<h2>Cofres e reservas</h2><div id="pnCofres"></div>') +
    '</div>';
  $('pnVerQuadro').onclick = () => irPara('quadro');
};
atual.painel = (per) => {
  if (!S.categorias.length && ui.carregou) {
    $('pnComecar').innerHTML = card('<h2>Vamos começar</h2><p>Seu Aurion ainda está vazio. Posso criar os cadastros que combinamos: categorias do Nubank e do Itaú com os orçamentos da planilha, contas fixas (saúde, celular, água e luz, treino, streaming, consórcio Virtus 2/80), os dois cartões e os cofres dos veículos. As pessoas do A receber você adiciona lá mesmo. Depois você muda o que quiser em Cadastros.</p><button class="pri" id="bSementes">Começar com meus cadastros</button><div class="msg" id="mSementes"></div>', '') + '<div style="height:16px"></div>';
    $('bSementes').onclick = async () => { $('bSementes').disabled = true; try { await db.lote(user.uid, sementes(chaveD(C.hoje()))); msg('mSementes', 'Pronto. Seus cadastros foram criados.'); } catch (e) { msg('mSementes', 'Não consegui gravar: ' + e.message, false); $('bSementes').disabled = false; } };
  } else $('pnComecar').innerHTML = '';
  const cats = resumoCategorias(per);
  const sai = saidas().filter((s) => naChave(per, chaveD(s.data)));
  const ent = entradas().filter((l) => naChave(per, chaveL(l)));
  const recebido = r2(ent.reduce((a, l) => a + l.valor, 0));
  const prevPend = per.chaves.flatMap(previstas).filter((e) => !e.pg);
  const aReceberPrev = r2(prevPend.reduce((a, e) => a + e.valor, 0));
  const gasto = r2(sai.reduce((a, s) => a + s.valor, 0));
  const contas = contasDoPer(per).filter((k) => k.tipo === 'conta');
  const contasFalta = r2(contas.filter((k) => !k.pg).reduce((a, k) => a + k.valor, 0));
  const nuFalta = r2(cats.filter((x) => x.c.banco !== 'Itaú' && !x.c.fixa && x.disp > 0).reduce((a, x) => a + x.disp, 0));
  const aPagar = r2(contasFalta + nuFalta);
  const sobra = r2(recebido + aReceberPrev - gasto - aPagar);
  const h = C.hoje(), c = per.um;
  let porDia = '';
  if (c && h >= c.ini && h <= c.fim) { const d = Math.max(1, C.diasEntre(h, c.fim) + 1); porDia = 'Dá para gastar ' + fmt(nuFalta / d) + ' por dia nas categorias do Nubank até o salário.'; }
  const kpi = (l, v, s = '', cor = '') => '<div class="card kpi"><div class="l">' + l + '</div><div class="v ' + cor + '">' + v + '</div><div class="sm mut">' + s + '</div></div>';
  $('pnKpis').innerHTML = kpi('Entradas', fmt(recebido + aReceberPrev), 'Recebido ' + fmt(recebido) + ' · previsto ' + fmt(aReceberPrev)) +
    kpi('Saídas', fmt(gasto), 'Já gasto no período') + kpi('A pagar', fmt(aPagar), 'Contas ' + fmt(contasFalta) + ' · categorias ' + fmt(nuFalta)) +
    kpi(c ? 'Sobra prevista em ' + br(c.fim) : 'Sobra prevista', fmt(sobra), porDia, sobra < 0 ? 'neg' : 'lime');
  // Avisos
  const av = [];
  const quadro = quadroItens();
  quadro.atr.forEach((k) => av.push(['r', k.nome + ' venceu em ' + br(k.venc) + ' (' + fmt(k.valor) + ').']));
  quadro.hoje.forEach((k) => av.push(['', k.nome + ' vence hoje (' + fmt(k.valor) + ').']));
  [chaveD(h), C.somaMes(chaveD(h), -1)].flatMap(previstas).filter((e) => e.status === 'atrasado').forEach((e) => av.push(['r', e.nome + ' era para ter caído em ' + br(e.data) + ' e ainda não foi marcado.' + (e.ref === 'aluguel' ? ' Vale cobrar.' : '')]));
  previstas(chaveD(h)).filter((e) => e.status === 'hoje').forEach((e) => av.push(['', e.nome + ' deve cair hoje. Quando cair, marque em Quadro de contas.']));
  const negs = cats.filter((x) => x.disp < 0);
  if (negs.length) av.push(['r', negs.map((x) => x.c.nome).join(', ') + (negs.length > 1 ? ' passaram' : ' passou') + ' do orçamento.']);
  $('pnAlertas').innerHTML = av.map(([k, t]) => '<div class="alert ' + k + '">' + esc(t) + '</div>').join('');
  // Tabelas de categorias
  const linha = (x) => '<tr><td data-l="Categoria"><span class="dot" style="background:' + esc(x.c.cor || '#A3A3A3') + '"></span>' + esc(x.c.nome) + '</td><td class="n" data-l="Orçado">' + fmt(x.orc) + '</td><td class="n" data-l="Gasto">' + fmt(x.gasto) + '</td><td class="n ' + (x.disp < 0 ? 'neg' : '') + '" data-l="Disponível">' + fmt(x.disp) + '</td><td class="n ' + (x.disp < 0 ? 'neg' : x.uso >= 75 ? 'warn' : '') + '" data-l="Uso">' + x.uso + '%</td></tr>';
  const nu = cats.filter((x) => x.c.banco !== 'Itaú');
  const tot = (arr, k) => r2(arr.reduce((a, x) => a + x[k], 0));
  $('pnNu').innerHTML = '<thead><tr><th>Categoria</th><th class="n">Orçado</th><th class="n">Gasto</th><th class="n">Disponível</th><th class="n">Uso</th></tr></thead><tbody>' + (nu.map(linha).join('') || '<tr><td colspan="5" class="mut">Nenhuma categoria ainda.</td></tr>') + '</tbody>' +
    (nu.length ? '<tfoot><tr><td>Total</td><td class="n">' + fmt(tot(nu, 'orc')) + '</td><td class="n">' + fmt(tot(nu, 'gasto')) + '</td><td class="n ' + (tot(nu, 'disp') < 0 ? 'neg' : '') + '">' + fmt(tot(nu, 'disp')) + '</td><td></td></tr></tfoot>' : '');
  const negTotal = r2(negs.filter((x) => x.c.banco !== 'Itaú').reduce((a, x) => a - x.disp, 0));
  const inv = S.cofres.find((k) => k.id === 'investimento' || /invest/i.test(k.nome));
  $('pnCobrir').innerHTML = negTotal > 0 && per.um ? '<p class="sm" style="margin-top:10px">Faltam ' + fmt(negTotal) + ' nas categorias negativas.' + (inv ? ' Sugestão: cobrir com o Investimento (' + fmt(saldoCofre(inv.id)) + ').' : '') + '</p>' + (inv ? '<button class="mini" id="bCobrir">Cobrir com Investimento</button>' : '') + '<div class="msg" id="mCobrir"></div>' : '';
  if ($('bCobrir')) $('bCobrir').onclick = async () => {
    const saldo = saldoCofre(inv.id);
    if (saldo < negTotal) return msg('mCobrir', 'O Investimento tem ' + fmt(saldo) + ' e faltam ' + fmt(negTotal) + '. Guarde mais nele em Cofres e metas.', false);
    const itens = negs.filter((x) => x.c.banco !== 'Itaú').map((x) => ({ nome: 'coberturas', obj: { chave: per.um.chave, categoriaId: x.c.id, valor: r2(-x.disp), data: C.hoje() } }));
    itens.push({ nome: 'movimentos', obj: { cofreId: inv.id, valor: -negTotal, data: C.hoje(), obs: 'Cobriu categorias negativas de ' + per.um.nome } });
    await db.lote(user.uid, itens); msg('mCobrir', 'Cobri ' + fmt(negTotal) + ' com o Investimento.');
  };
  const it = cats.filter((x) => x.c.banco === 'Itaú');
  $('pnIt').innerHTML = '<thead><tr><th>Categoria</th><th class="n">Valor do mês</th><th class="n">Pago</th><th>Situação</th></tr></thead><tbody>' + (it.map((x) => {
    const k = contas.find((y) => y.conta.categoriaId === x.c.id);
    const sit = k ? (k.pg ? '<span class="ok">paga</span>' : k.venc < h ? '<span class="neg">venceu ' + br(k.venc) + '</span>' : k.venc === h ? '<span class="warn">vence hoje</span>' : 'vence ' + br(k.venc)) : (x.gasto >= x.orc && x.orc > 0 ? '<span class="ok">paga</span>' : 'no mês');
    const valor = k ? k.valor * (per.chaves.length > 1 ? 1 : 1) : x.orc;
    return '<tr><td data-l="Categoria">' + esc(x.c.nome) + '</td><td class="n" data-l="Valor do mês">' + fmt(k && per.um ? valor : x.orc) + '</td><td class="n" data-l="Pago">' + fmt(x.gasto) + '</td><td data-l="Situação">' + sit + '</td></tr>';
  }).join('') || '<tr><td colspan="4" class="mut">Nenhuma categoria do Itaú.</td></tr>') + '</tbody>';
  // Quadro resumido
  const mini = (arr, rot, cls) => arr.length ? '<h3 class="' + cls + '" style="margin-top:8px">' + rot + ' · ' + arr.length + '</h3>' + arr.slice(0, 4).map((k) => '<div class="item"><div class="h"><span>' + esc(k.nome) + '</span><span>' + fmt(k.valor) + '</span></div><div class="sm mut">vence ' + br(k.venc) + ' · ' + esc(k.banco) + '</div></div>').join('') : '';
  $('pnQuadro').innerHTML = (mini(quadro.atr, 'Atrasada', 'neg') + mini(quadro.hoje, 'Vence hoje', 'warn') + mini(quadro.prox, 'Próximos 21 dias', '')) || '<p class="mut">Nada vencendo nos próximos 21 dias.</p>';
  pintarTransf('pnTransf', per);
  // Cofres
  $('pnCofres').innerHTML = S.cofres.length ? S.cofres.slice().sort((a, b) => (a.banco || '').localeCompare(b.banco || '')).map((k) => { const s = saldoCofre(k.id); const pct = k.meta ? Math.min(100, Math.round((s / k.meta) * 100)) : null; return '<div style="margin:8px 0"><div class="h" style="display:flex;justify-content:space-between;gap:8px"><span>' + esc(k.nome) + ' <span class="sm mut">· ' + esc(k.banco) + '</span></span><b>' + fmt(s) + '</b></div>' + (pct !== null ? '<div class="bar"><i style="width:' + pct + '%"></i></div><div class="sm mut">' + pct + '% de ' + fmt(k.meta) + (k.metaNome ? ' · ' + esc(k.metaNome) : '') + '</div>' : '') + '</div>'; }).join('') : '<p class="mut">Nenhum cofre ainda.</p>';
};
function pintarTransf(id, per) {
  const el = $(id); if (!el) return;
  const nuCats = new Set(S.categorias.filter((c) => c.banco === 'Nubank').map((c) => c.id));
  const compras = S.lancamentos.filter((l) => l.tipo === 'gasto' && ehCredito(l) && !ehParcelado(l) && nuCats.has(l.categoriaId) && naChave(per, chaveD(l.data)));
  const total = r2(compras.reduce((a, l) => a + parteMinha(l), 0));
  const feito = r2(S.transferencias.filter((t) => per.chaves.includes(t.chave)).reduce((a, t) => a + t.valor, 0));
  const falta = r2(total - feito);
  el.innerHTML = '<p class="kpi"><span class="v ' + (falta > 0 ? 'lime' : '') + '">' + fmt(Math.max(falta, 0)) + '</span></p><p class="sm mut">Compras no cartão com categoria do Nubank: ' + fmt(total) + '. Já transferido: ' + fmt(feito) + '. Esse dinheiro vai para a categoria da fatura no Itaú.</p>' +
    (falta > 0 && per.um ? '<button class="mini" id="' + id + 'B">Transferi</button>' : '') + '<div class="msg" id="' + id + 'M"></div>';
  const b = $(id + 'B'); if (b) b.onclick = async () => { await add('transferencias', { valor: falta, data: C.hoje(), chave: per.um.chave, de: 'Nubank', para: 'Itaú' }); msg(id + 'M', 'Anotei a transferência de ' + fmt(falta) + '.'); };
}

// ---------- Lançamentos ----------
const agoraHora = () => { const d = new Date(); return C.pad(d.getHours()) + ':' + C.pad(d.getMinutes()); };
montar.lancamentos = () => {
  $('v-lancamentos').innerHTML = '<div class="grid g2" style="align-items:start">' +
    card('<h2>Falar ou escrever</h2><p class="sm mut">Do jeito que você falaria: "gastei 30 no Uber", "mercado 85,90 ontem no dinheiro", "50 no cartão Nubank em 3x", "recebi 500 no Itaú", "Maria me pagou 100". Eu mostro o que entendi e só lanço depois do seu sim.</p>' +
      '<form class="chat" id="fFrase"><input id="frase" aria-label="Frase do lançamento" placeholder="gastei 30 no Uber" autocomplete="off"><button type="button" id="bMic" class="hide" aria-label="Falar">🎤</button><button class="pri" type="submit">Entender</button></form><div id="fraseRes"></div>') +
    card('<h2 id="fTitulo">Novo lançamento</h2>' +
      '<div class="chips" style="margin-bottom:12px" role="radiogroup" aria-label="Tipo"><button type="button" class="mini" id="tGasto">Gasto</button><button type="button" class="mini" id="tEntrada">Entrada</button></div>' +
      '<form class="form" id="fLanc">' +
      '<label class="f">Valor (R$)<input id="fValor" inputmode="decimal" placeholder="0,00" required></label>' +
      '<label class="f gasto">Categoria<select id="fCat"></select></label>' +
      '<label class="f entrada hide">Origem<select id="fOrigem">' + opts(ORIGENS) + '</select></label>' +
      '<label class="f entrada hide" id="lRecDe">De quem (a receber)<select id="fRecDe"></select></label>' +
      '<label class="f gasto">Forma de pagamento<select id="fForma"></select></label>' +
      '<label class="f">Banco<select id="fBanco"></select></label>' +
      '<label class="f gasto cred hide">Parcelas<input id="fParc" type="number" min="1" max="48" value="1" inputmode="numeric"></label>' +
      '<label class="f gasto cred hide">Para quem<select id="fPara"></select></label>' +
      '<label class="f gasto para hide">Quanto é da outra pessoa (R$)<input id="fParte" inputmode="decimal" placeholder="tudo"></label>' +
      '<label class="f full">Descrição<input id="fDesc" placeholder="Ex.: almoço"></label>' +
      '<label class="f">Data<input id="fData" type="date" required></label>' +
      '<label class="f">Hora<input id="fHora" type="time"></label>' +
      '<label class="chk entrada hide full"><input type="checkbox" id="fAdi"> É o vale (adiantamento do salário)</label>' +
      '<div class="full row"><button class="pri" type="submit" id="bLancar">Lançar</button><button type="button" class="hide" id="bCancEd">Cancelar edição</button></div>' +
      '<div class="full sm mut" id="fParcInfo"></div><div class="msg full" id="mLanc"></div></form>') +
    '</div><div style="height:16px"></div>' +
    card('<div class="row" style="justify-content:space-between;align-items:center;margin-bottom:8px"><h2 style="margin:0">Lançamentos do período</h2><label class="f" style="flex:0 1 220px">Ordenar<select id="fOrdem">' + opts([['desc', 'Mais recente primeiro'], ['asc', 'Mais antigo primeiro'], ['barato', 'Mais barato primeiro'], ['caro', 'Mais caro primeiro']]) + '</select></label></div>' +
      '<input id="fBusca" placeholder="Procurar na lista" aria-label="Procurar" style="margin-bottom:8px"><div class="scroll"><table class="stack" id="tLanc"></table></div><div class="msg" id="mLista"></div>');
  let tipo = 'gasto';
  const setTipo = (t) => { tipo = t; $('tGasto').className = 'mini' + (t === 'gasto' ? ' pri' : ''); $('tEntrada').className = 'mini' + (t === 'entrada' ? ' pri' : ''); document.querySelectorAll('#fLanc .gasto').forEach((e) => e.classList.toggle('hide', t !== 'gasto')); document.querySelectorAll('#fLanc .entrada').forEach((e) => e.classList.toggle('hide', t !== 'entrada')); ajustaCred(); $('bLancar').textContent = ui.editando ? 'Salvar alterações' : t === 'gasto' ? 'Lançar gasto' : 'Lançar entrada'; };
  const ajustaCred = () => {
    const cred = tipo === 'gasto' && $('fForma').value === 'Cartão de crédito';
    document.querySelectorAll('#fLanc .cred').forEach((e) => e.classList.toggle('hide', !cred));
    document.querySelectorAll('#fLanc .para').forEach((e) => e.classList.toggle('hide', !cred || !$('fPara').value));
    $('lRecDe').classList.toggle('hide', tipo !== 'entrada' || $('fOrigem').value !== 'Reembolso');
    const v = num($('fValor').value), n = +$('fParc').value || 1;
    let info = '';
    if (cred) { const cart = cartaoDoBanco($('fBanco').value); info = cart ? 'Vai para a fatura do ' + cart.nome + (n > 1 && v > 0 ? ': ' + n + 'x de ' + brl(v / n) + ', uma parcela em cada fatura a partir desta.' : '.') : 'Não achei cartão de crédito do ' + $('fBanco').value + '. Cadastre em Cadastros > Cartões.'; if (n > 1) info += ' Parcelado conta como despesa fixa, fora da categoria.'; }
    $('fParcInfo').textContent = info;
  };
  $('tGasto').onclick = () => setTipo('gasto'); $('tEntrada').onclick = () => setTipo('entrada');
  ['fForma', 'fBanco', 'fParc', 'fValor', 'fPara', 'fOrigem'].forEach((id) => $(id).addEventListener('input', ajustaCred));
  $('fCat').onchange = () => { const c = catDe($('fCat').value); if (c && c.banco && cfg().bancos.includes(c.banco) && $('fForma').value !== 'Cartão de crédito') $('fBanco').value = c.banco; ajustaCred(); };
  const limpar = () => { ui.editando = null; $('fLanc').reset(); $('fData').value = C.hoje(); $('fHora').value = agoraHora(); $('fParc').value = 1; $('fTitulo').textContent = 'Novo lançamento'; $('bCancEd').classList.add('hide'); setTipo(tipo); };
  $('bCancEd').onclick = limpar;
  setTimeout(() => { $('fData').value = C.hoje(); $('fHora').value = agoraHora(); setTipo('gasto'); }, 0);
  $('fLanc').onsubmit = async (ev) => {
    ev.preventDefault();
    const valor = r2(num($('fValor').value));
    if (!(valor > 0)) return msg('mLanc', 'Digite um valor maior que zero.', false);
    const base = { tipo, valor, banco: $('fBanco').value, descricao: $('fDesc').value.trim(), data: $('fData').value || C.hoje(), hora: $('fHora').value || '' };
    let obj;
    if (tipo === 'gasto') {
      const forma = $('fForma').value, catId = $('fCat').value;
      if (!catId) return msg('mLanc', 'Escolha a categoria.', false);
      obj = { ...base, categoriaId: catId, forma, parcelas: 1, cartaoId: null, paraQuem: null, parteOutro: null };
      if (forma === 'Cartão de crédito') {
        const cart = cartaoDoBanco(base.banco);
        if (!cart) return msg('mLanc', 'Não achei cartão de crédito do ' + base.banco + '. Cadastre em Cadastros > Cartões.', false);
        obj.cartaoId = cart.id; obj.parcelas = Math.max(1, Math.min(48, parseInt($('fParc').value, 10) || 1));
        if ($('fPara').value) { obj.paraQuem = $('fPara').value; const p = num($('fParte').value); obj.parteOutro = p > 0 ? Math.min(r2(p), valor) : valor; }
      }
      if (!obj.descricao) obj.descricao = (catDe(catId) || {}).nome || 'Gasto';
    } else {
      obj = { ...base, origem: $('fOrigem').value, adiantamento: $('fAdi').checked, recebidoDe: $('fOrigem').value === 'Reembolso' ? ($('fRecDe').value || null) : null };
      if (!obj.descricao) obj.descricao = obj.origem;
    }
    try {
      if (ui.editando) { await put('lancamentos', ui.editando, obj); msg('mLanc', 'Alteração salva.'); }
      else { await add('lancamentos', obj); msg('mLanc', (tipo === 'gasto' ? 'Gasto de ' : 'Entrada de ') + brl(valor) + ' lançado.'); }
      const t = tipo; limpar(); setTipo(t);
    } catch (e) { msg('mLanc', 'Não consegui salvar: ' + e.message, false); }
  };
  $('fOrdem').value = ui.ordem; $('fOrdem').onchange = () => { ui.ordem = $('fOrdem').value; lembrarUi(); atualizar(); };
  $('fBusca').oninput = () => atualizar();
  // Edição e exclusão na lista
  $('tLanc').onclick = async (ev) => {
    const b = ev.target.closest('button[data-acao]'); if (!b) return;
    const l = S.lancamentos.find((x) => x.id === b.dataset.id); if (!l) return;
    if (b.dataset.acao === 'del') {
      if (b.dataset.conf !== '1') { b.dataset.conf = '1'; b.textContent = 'Confirmar'; b.classList.add('dng'); return; }
      await del('lancamentos', l.id);
      const pg = S.pagamentos.find((p) => p.lancamentoId === l.id); if (pg) await del('pagamentos', pg.id);
      msg('mLista', 'Lançamento excluído.');
    } else {
      ui.editando = l.id; setTipo(l.tipo);
      $('fValor').value = String(l.valor).replace('.', ','); $('fBanco').value = l.banco || 'Nubank'; $('fDesc').value = l.descricao || ''; $('fData').value = l.data; $('fHora').value = l.hora || '';
      if (l.tipo === 'gasto') { $('fCat').value = l.categoriaId || ''; $('fForma').value = l.forma || 'Pix'; $('fParc').value = l.parcelas || 1; $('fPara').value = l.paraQuem || ''; $('fParte').value = l.paraQuem && l.parteOutro !== l.valor ? String(l.parteOutro).replace('.', ',') : ''; }
      else { $('fOrigem').value = l.origem || 'Outra entrada'; $('fAdi').checked = !!l.adiantamento; $('fRecDe').value = l.recebidoDe || ''; }
      $('fTitulo').textContent = 'Editar lançamento'; $('bCancEd').classList.remove('hide'); setTipo(l.tipo); ajustaCred();
      $('fLanc').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };
  // Frase e microfone
  let pend = null;
  const mostrarFrase = () => {
    if (!pend) { $('fraseRes').innerHTML = ''; return; }
    const r = pend, c = catDe(r.categoriaId), p = pessoaDe(r.recebidoDe);
    const partes = r.tipo === 'entrada'
      ? ['Entrada de <b>' + (r.valor ? brl(r.valor) : '?') + '</b>', 'origem ' + esc(r.origem), p ? 'de ' + esc(p.nome) : '', 'no ' + esc(r.banco), br(r.data)]
      : ['Gasto de <b>' + (r.valor ? brl(r.valor) : '?') + '</b>', c ? 'em ' + esc(c.nome) : '<span class="warn">sem categoria</span>', esc(r.forma) + ' · ' + esc(r.banco), r.parcelas > 1 ? r.parcelas + 'x' : '', br(r.data)];
    const falta = !r.valor ? 'Não achei o valor.' : r.tipo === 'gasto' && !c ? 'Escolha a categoria abaixo.' : '';
    $('fraseRes').innerHTML = '<div class="item" style="margin-top:12px"><div>' + partes.filter(Boolean).join(' · ') + '</div>' +
      (r.tipo === 'gasto' ? '<label class="f">Categoria<select id="frCat"><option value="">Escolha</option>' + opts(catsOrd().map((x) => [x.id, x.nome + ' (' + x.banco + ')']), r.categoriaId) + '</select></label>' : '') +
      (falta ? '<div class="warn sm">' + falta + '</div>' : '') +
      '<div class="row"><button class="pri" id="frSim">Lançar</button><button id="frForm">Abrir no formulário</button><button class="lnk" id="frNao">Cancelar</button></div></div>';
    if ($('frCat')) $('frCat').onchange = () => { pend.categoriaId = $('frCat').value; const cc = catDe(pend.categoriaId); if (cc && pend.forma !== 'Cartão de crédito' && pend.forma !== 'Dinheiro') pend.banco = cc.banco === 'Itaú' ? 'Itaú' : 'Nubank'; mostrarFrase(); };
    $('frNao').onclick = () => { pend = null; mostrarFrase(); };
    $('frForm').onclick = () => {
      setTipo(r.tipo); $('fValor').value = r.valor ? String(r.valor).replace('.', ',') : ''; $('fBanco').value = r.banco || 'Nubank'; $('fDesc').value = r.descricao || ''; $('fData').value = r.data;
      if (r.tipo === 'gasto') { $('fCat').value = r.categoriaId || ''; $('fForma').value = r.forma || 'Pix'; $('fParc').value = r.parcelas || 1; } else { $('fOrigem').value = r.origem || 'Outra entrada'; $('fAdi').checked = !!r.adiantamento; $('fRecDe').value = r.recebidoDe || ''; }
      ajustaCred(); pend = null; mostrarFrase(); $('fLanc').scrollIntoView({ behavior: 'smooth' });
    };
    $('frSim').onclick = async () => {
      if (!r.valor || (r.tipo === 'gasto' && !r.categoriaId)) return;
      const obj = { tipo: r.tipo, valor: r2(r.valor), banco: r.banco, descricao: r.descricao, data: r.data, hora: r.data === C.hoje() ? agoraHora() : '' };
      if (r.tipo === 'gasto') { Object.assign(obj, { categoriaId: r.categoriaId, forma: r.forma, parcelas: 1, cartaoId: null, paraQuem: null, parteOutro: null }); if (r.forma === 'Cartão de crédito') { const cart = cartaoDoBanco(r.banco); if (!cart) { $('fraseRes').insertAdjacentHTML('beforeend', '<div class="warn sm">Não achei cartão do ' + esc(r.banco) + '.</div>'); return; } obj.cartaoId = cart.id; obj.parcelas = r.parcelas || 1; } }
      else Object.assign(obj, { origem: r.origem, adiantamento: !!r.adiantamento, recebidoDe: r.recebidoDe || null });
      await add('lancamentos', obj); pend = null; $('frase').value = ''; $('fraseRes').innerHTML = '<div class="msg lime">Lançado: ' + esc(obj.descricao) + ', ' + brl(obj.valor) + '.</div>';
    };
  };
  $('fFrase').onsubmit = (ev) => { ev.preventDefault(); const t = $('frase').value.trim(); if (!t) return; pend = interpretar(t, { categorias: S.categorias, pessoas: S.pessoas }); mostrarFrase(); };
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (SR) {
    $('bMic').classList.remove('hide');
    $('bMic').onclick = () => {
      try {
        const rec = new SR(); rec.lang = 'pt-BR'; rec.interimResults = false; rec.maxAlternatives = 1;
        $('bMic').textContent = '…'; $('frase').placeholder = 'Pode falar';
        rec.onresult = (e) => { $('frase').value = e.results[0][0].transcript; $('fFrase').requestSubmit(); };
        rec.onerror = (e) => { $('fraseRes').innerHTML = '<div class="msg warn">Não consegui ouvir' + (e.error === 'not-allowed' ? ': o navegador não deixou usar o microfone.' : '. Tente de novo ou escreva.') + '</div>'; };
        rec.onend = () => { $('bMic').textContent = '🎤'; $('frase').placeholder = 'gastei 30 no Uber'; };
        rec.start();
      } catch { $('bMic').textContent = '🎤'; }
    };
  }
};
atual.lancamentos = (per) => {
  const g = cfg();
  setOpts($('fCat'), catsOrd().map((c) => [c.id, c.nome + ' (' + c.banco + ')']), 'Escolha');
  setOpts($('fForma'), g.formas); setOpts($('fBanco'), g.bancos);
  setOpts($('fPara'), S.pessoas.map((p) => [p.id, p.nome]), 'Pra mim');
  setOpts($('fRecDe'), S.pessoas.map((p) => [p.id, p.nome]), 'Ninguém');
  const busca = ($('fBusca').value || '').toLowerCase();
  let lista = S.lancamentos.filter((l) => naChave(per, l.tipo === 'entrada' ? chaveL(l) : chaveD(l.data)) && noPerLanc(per, l));
  if (busca) lista = lista.filter((l) => [l.descricao, (catDe(l.categoriaId) || {}).nome, l.banco, l.forma, l.origem].join(' ').toLowerCase().includes(busca));
  const k = (l) => l.data + ' ' + (l.hora || '00:00');
  lista.sort((a, b) => ui.ordem === 'barato' ? a.valor - b.valor : ui.ordem === 'caro' ? b.valor - a.valor : ui.ordem === 'asc' ? k(a).localeCompare(k(b)) : k(b).localeCompare(k(a)));
  const totG = r2(lista.filter((l) => l.tipo === 'gasto').reduce((a, l) => a + l.valor, 0)), totE = r2(lista.filter((l) => l.tipo === 'entrada').reduce((a, l) => a + l.valor, 0));
  $('tLanc').innerHTML = '<thead><tr><th>Data</th><th>Descrição</th><th>Categoria / origem</th><th class="n">Valor</th><th></th></tr></thead><tbody>' + (lista.map((l) => {
    const c = catDe(l.categoriaId), p = pessoaDe(l.paraQuem), rp = pessoaDe(l.recebidoDe);
    const det = l.tipo === 'entrada' ? esc(l.origem || 'Entrada') + (rp ? ' · ' + esc(rp.nome) : '') + ' · ' + esc(l.banco) : '<span class="dot" style="background:' + esc((c && c.cor) || '#A3A3A3') + '"></span>' + esc(c ? c.nome : 'Sem categoria') + ' · ' + esc(ehCredito(l) ? 'Cartão ' + l.banco : (l.forma || '') + ' ' + l.banco) + (ehParcelado(l) ? ' · ' + l.parcelas + 'x' : '') + (p ? ' · para ' + esc(p.nome) + (l.parteOutro !== l.valor ? ' (' + brl(l.parteOutro) + ')' : '') : '');
    return '<tr><td data-l="Data">' + br(l.data) + (l.hora ? ' · ' + esc(l.hora) : '') + '</td><td data-l="Descrição">' + esc(l.descricao) + '</td><td data-l="Detalhe" class="sm">' + det + '</td><td class="n ' + (l.tipo === 'entrada' ? 'ok' : '') + '" data-l="Valor">' + (l.tipo === 'entrada' ? '+' : '') + fmt(l.valor) + '</td><td class="n" data-l=""><button class="mini" data-acao="edit" data-id="' + esc(l.id) + '">Editar</button> <button class="mini" data-acao="del" data-id="' + esc(l.id) + '">Excluir</button></td></tr>';
  }).join('') || '<tr><td colspan="5" class="mut">Nenhum lançamento nesse período.</td></tr>') + '</tbody>' + (lista.length ? '<tfoot><tr><td colspan="3">' + lista.length + ' lançamentos · gastos ' + fmt(totG) + ' · entradas ' + fmt(totE) + '</td><td colspan="2"></td></tr></tfoot>' : '');
};
const noPerLanc = (per, l) => ui.perModo !== 'pers' || noPer(per, l.data);

// ---------- Quadro de contas ----------
function quadroItens() {
  const h = C.hoje(), c0 = C.ciclo(chaveD(h), cfg().nUtil);
  const lim = C.addDias(h, 21);
  const uni = contasEntre(C.addDias(h, -75), lim > c0.fim ? lim : c0.fim);
  return {
    atr: uni.filter((k) => !k.pg && k.venc < h),
    hoje: uni.filter((k) => !k.pg && k.venc === h),
    prox: uni.filter((k) => !k.pg && k.venc > h && k.venc <= lim),
    paga: uni.filter((k) => k.pg && k.venc >= c0.ini && k.venc <= c0.fim)
  };
}
function dialogo(titulo, corpo, onOk, rotuloOk = 'Confirmar') {
  $('dlg').innerHTML = '<div class="dlg" role="dialog" aria-modal="true" aria-label="' + esc(titulo) + '"><div class="card"><h2>' + esc(titulo) + '</h2><form id="dForm" class="grid" style="gap:12px">' + corpo + '<div class="row"><button class="pri" type="submit">' + esc(rotuloOk) + '</button><button type="button" id="dCanc">Cancelar</button></div><div class="msg" id="dMsg"></div></form></div></div>';
  const fechar = () => { $('dlg').innerHTML = ''; };
  $('dCanc').onclick = fechar;
  $('dlg').querySelector('.dlg').onclick = (e) => { if (e.target.classList.contains('dlg')) fechar(); };
  document.addEventListener('keydown', function esc_(e) { if (e.key === 'Escape') { fechar(); document.removeEventListener('keydown', esc_); } });
  $('dForm').onsubmit = async (e) => { e.preventDefault(); try { const r = await onOk(); if (r !== false) fechar(); } catch (x) { msg('dMsg', 'Não consegui salvar: ' + x.message, false); } };
  setTimeout(() => $('dForm').querySelector('input,select')?.focus(), 30);
}
function pagarConta(k) {
  const g = cfg();
  const corpo = '<p class="sm mut">' + esc(k.nome) + ', venceu/vence ' + br(k.venc) + '.</p>' +
    '<label class="f">Valor pago (R$)<input id="dValor" inputmode="decimal" value="' + String(r2(k.valor)).replace('.', ',') + '"></label>' +
    '<label class="f">Pago pelo banco<select id="dBanco">' + opts(g.bancos.filter((b) => b !== 'Dinheiro').concat(['Dinheiro']), k.banco) + '</select></label>' +
    '<label class="f">Data do pagamento<input id="dData" type="date" value="' + C.hoje() + '"></label>' +
    (k.tipo === 'conta' ? '<label class="f">Forma<select id="dForma">' + opts(['Pix', 'Boleto', 'Cartão de débito', 'Transferência (TED)', 'Dinheiro'], 'Pix') + '</select></label>' : '<p class="sm mut">Pagar a fatura não conta como gasto de novo: as compras já contaram quando você lançou.</p>');
  dialogo('Paguei: ' + k.nome, corpo, async () => {
    const valor = r2(num($('dValor').value)); if (!(valor >= 0)) { msg('dMsg', 'Valor inválido.', false); return false; }
    const data = $('dData').value || C.hoje(), banco = $('dBanco').value;
    if (k.tipo === 'conta') {
      const lancId = await add('lancamentos', { tipo: 'gasto', valor, banco, forma: $('dForma').value, categoriaId: k.conta.categoriaId || null, descricao: k.nome, data, hora: data === C.hoje() ? agoraHora() : '', parcelas: 1, contaId: k.ref, chaveConta: k.chave });
      await add('pagamentos', { tipo: 'conta', ref: k.ref, chave: k.chave, valor, data, banco, lancamentoId: lancId });
    } else await add('pagamentos', { tipo: 'fatura', ref: k.ref, chave: k.chave, valor, data, banco });
  }, 'Confirmar pagamento');
}
function receberPrevista(e) {
  const g = cfg();
  dialogo('Caiu: ' + e.nome, '<label class="f">Quanto caiu (R$)<input id="dValor" inputmode="decimal" value="' + String(r2(e.valor)).replace('.', ',') + '"></label><label class="f">Em qual banco<select id="dBanco">' + opts(g.bancos, e.banco) + '</select></label><label class="f">Data<input id="dData" type="date" value="' + C.hoje() + '"></label>' +
    (e.ref === 'salario' ? '<p class="sm mut">O que passar do salário fixo você pode lançar depois como Renda extra.</p>' : ''), async () => {
    const valor = r2(num($('dValor').value)); if (!(valor > 0)) { msg('dMsg', 'Digite quanto caiu.', false); return false; }
    const data = $('dData').value || C.hoje();
    const lancId = await add('lancamentos', { tipo: 'entrada', valor, banco: $('dBanco').value, origem: e.origem, adiantamento: !!e.adiantamento, descricao: e.nome, data, hora: data === C.hoje() ? agoraHora() : '', previsto: e.ref, chavePrevisto: e.chave });
    await add('pagamentos', { tipo: 'previsto', ref: e.ref, chave: e.chave, valor, data, lancamentoId: lancId });
  });
}
montar.quadro = () => {
  $('v-quadro').innerHTML = '<div class="grid g4" id="qKpis" style="margin-bottom:16px"></div>' +
    card('<h2>Entradas previstas</h2><div id="qPrev"></div><p class="sm mut">Salário no 5º dia útil (sábado conta), vale no dia 15 e aluguel por volta do dia 5. Os valores ficam em Cadastros > Entradas do mês.</p>') + '<div style="height:16px"></div>' +
    '<div id="qTransf"></div>' +
    '<div class="cols" id="qCols"></div><div style="height:16px"></div>' +
    card('<h2>Todas as contas do período</h2><div class="scroll"><table class="stack" id="qTab"></table></div>');
  $('v-quadro').addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-pagar],button[data-caiu],button[data-desfaz]'); if (!b) return;
    if (b.dataset.pagar) { const k = quadroItens(); const all = [...k.atr, ...k.hoje, ...k.prox, ...contasDoPer(periodo())]; const it = all.find((x) => x.tipo + '|' + x.ref + '|' + x.chave === b.dataset.pagar); if (it) pagarConta(it); }
    if (b.dataset.caiu) { const [ref, chave] = b.dataset.caiu.split('|'); const e = previstas(chave).find((x) => x.ref === ref); if (e) receberPrevista(e); }
    if (b.dataset.desfaz) {
      if (b.dataset.conf !== '1') { b.dataset.conf = '1'; b.textContent = 'Confirmar desfazer'; return; }
      const pg = S.pagamentos.find((p) => p.id === b.dataset.desfaz); if (!pg) return;
      (async () => { if (pg.lancamentoId) await del('lancamentos', pg.lancamentoId); await del('pagamentos', pg.id); })();
    }
  });
};
const itemConta = (k, botao) => '<div class="item"><div class="h"><span>' + esc(k.nome) + '</span><span>' + fmt(k.valor) + '</span></div><div class="sm mut">' + (k.pg ? 'paga em ' + br(k.pg.data) : 'vence ' + br(k.venc)) + ' · ' + esc(k.banco) + (k.variavel && !k.pg ? ' · valor muda todo mês' : '') + '</div>' +
  (botao ? '<div><button class="mini pri" data-pagar="' + esc(k.tipo + '|' + k.ref + '|' + k.chave) + '">Paguei</button></div>' : '<div><button class="mini lnk" data-desfaz="' + esc(k.pg.id) + '">Desfazer</button></div>') + '</div>';
atual.quadro = (per) => {
  const q = quadroItens();
  const col = (t, arr, cls, b) => '<div class="col"><h3 class="' + cls + '">' + t + ' · ' + arr.length + '</h3>' + (arr.map((k) => itemConta(k, b)).join('') || '<p class="sm mut">Nada aqui.</p>') + '</div>';
  $('qCols').innerHTML = col('Atrasada', q.atr, 'neg', true) + col('Vence hoje', q.hoje, 'warn', true) + col('Próximos 21 dias', q.prox, '', true) + col('Paga', q.paga, 'ok', false);
  const contas = contasDoPer(per);
  const tot = r2(contas.reduce((a, k) => a + k.valor, 0)), pg = r2(contas.filter((k) => k.pg).reduce((a, k) => a + k.valor, 0));
  const rec = r2(aReceber().reduce((a, x) => a + Math.max(0, x.falta), 0));
  const kpi = (l, v) => '<div class="card kpi"><div class="l">' + l + '</div><div class="v">' + v + '</div></div>';
  $('qKpis').innerHTML = kpi('Contas do período', fmt(tot)) + kpi('Já pago', fmt(pg)) + kpi('Falta pagar', fmt(tot - pg)) + kpi('A receber', fmt(rec));
  const h = C.hoje();
  $('qTab').innerHTML = '<thead><tr><th>Conta</th><th>Vence</th><th>Pago em</th><th>Banco</th><th class="n">Valor</th><th>Situação</th><th></th></tr></thead><tbody>' + (contas.map((k) => '<tr><td data-l="Conta">' + esc(k.nome) + '</td><td data-l="Vence">' + br(k.venc) + '</td><td data-l="Pago em">' + (k.pg ? br(k.pg.data) : '') + '</td><td data-l="Banco">' + esc(k.banco) + '</td><td class="n" data-l="Valor">' + fmt(k.valor) + '</td><td data-l="Situação">' + (k.pg ? '<span class="ok">paga</span>' : k.venc < h ? '<span class="neg">atrasada</span>' : k.venc === h ? '<span class="warn">vence hoje</span>' : 'a pagar') + '</td><td data-l="">' + (k.pg ? '<button class="mini lnk" data-desfaz="' + esc(k.pg.id) + '">Desfazer</button>' : '<button class="mini" data-pagar="' + esc(k.tipo + '|' + k.ref + '|' + k.chave) + '">Paguei</button>') + '</td></tr>').join('') || '<tr><td colspan="7" class="mut">Nenhuma conta cadastrada. Cadastre em Cadastros > Contas mensais.</td></tr>') + '</tbody>';
  const prev = per.chaves.flatMap(previstas);
  $('qPrev').innerHTML = prev.length ? prev.map((e) => '<div class="item" style="margin-bottom:8px"><div class="h"><span>' + esc(e.nome) + '</span><span>' + fmt(e.pg ? e.pg.valor : e.valor) + '</span></div><div class="sm">' + (e.pg ? '<span class="ok">recebido em ' + br(e.pg.data) + '</span>' : e.status === 'atrasado' ? '<span class="neg">atrasado: previsto para ' + br(e.data) + (e.ref === 'aluguel' ? '. Vale cobrar' + (cfg().aluguel.pagador ? ' ' + esc(cfg().aluguel.pagador) : '') : '') + '</span>' : e.status === 'hoje' ? '<span class="warn">previsto para hoje</span>' : 'previsto para ' + br(e.data)) + ' · ' + esc(e.banco) + '</div><div>' + (e.pg ? '<button class="mini lnk" data-desfaz="' + esc(e.pg.id) + '">Desfazer</button>' : '<button class="mini pri" data-caiu="' + esc(e.ref + '|' + e.chave) + '">Caiu</button>') + '</div></div>').join('') : '<p class="mut">Nenhuma entrada prevista. Coloque os valores em Cadastros > Entradas do mês.</p>';
  $('qTransf').innerHTML = card('<h2>A transferir do Nubank para o Itaú</h2><div id="qTr"></div>') + '<div style="height:16px"></div>';
  pintarTransf('qTr', per);
};

// ---------- Cartões e faturas ----------
montar.cartoes = () => {
  $('v-cartoes').innerHTML = '<p class="mut">Os cartões fecham no último dia do mês, as parcelas entram no dia 1 e a fatura vence no dia de vencimento do mês seguinte. A fatura é a soma das compras do mês que você lançou no crédito.</p>' +
    '<div class="row" style="margin:8px 0 16px"><label class="f" style="flex:0 1 240px">Fatura de<select id="cMes"></select></label></div><div class="grid g2" id="cLista"></div>';
  $('cMes').onchange = () => atualizar();
  $('v-cartoes').addEventListener('click', (ev) => { const b = ev.target.closest('button[data-pagar]'); if (!b) return; const [, ref, chave] = b.dataset.pagar.split('|'); const cart = cartaoDe(ref); if (cart) pagarConta({ tipo: 'fatura', ref, chave, nome: 'Fatura ' + cart.nome + ' (' + C.MES_CURTO[+chave.slice(5) - 1] + ')', valor: totalFatura(ref, chave), venc: C.vencFatura(chave, cart.diaVenc || 8), banco: cart.pagaPor || 'Itaú' }); });
};
atual.cartoes = (per) => {
  const hm = C.mesCal(C.hoje());
  const meses = Array.from({ length: 15 }, (_, i) => C.somaMes(hm, i - 9)).reverse();
  const sel = $('cMes').value || hm;
  $('cMes').innerHTML = opts(meses.map((m) => [m, C.MESES[+m.slice(5) - 1] + ' de ' + m.slice(0, 4) + (m === hm ? ' (aberta)' : '')]), sel);
  const m = $('cMes').value;
  $('cLista').innerHTML = S.cartoes.length ? S.cartoes.map((cart) => {
    const itens = itensFatura(cart.id, m), total = r2(itens.reduce((a, x) => a + x.p.valor, 0)), pg = pago('fatura', cart.id, m);
    const usado = limiteUsado(cart.id), lim = cart.limite || 0;
    const prox = totalFatura(cart.id, C.somaMes(m, 1));
    const status = pg ? '<span class="ok">paga em ' + br(pg.data) + '</span>' : m >= hm ? 'aberta' : C.vencFatura(m, cart.diaVenc || 8) < C.hoje() ? '<span class="neg">vencida</span>' : 'fechada';
    return card('<div class="h" style="display:flex;justify-content:space-between;gap:8px;align-items:center"><h2 style="margin:0">' + esc(cart.nome) + '</h2><span class="chip">' + esc(cart.bandeira || '') + '</span></div>' +
      '<p class="kpi" style="margin:12px 0 4px"><span class="l">Fatura · ' + status + '</span><br><span class="v">' + fmt(total) + '</span></p><p class="sm mut">Fecha ' + br(C.iso(new Date(+m.slice(0, 4), +m.slice(5), 0))) + ' · vence ' + br(C.vencFatura(m, cart.diaVenc || 8)) + ', paga pelo ' + esc(cart.pagaPor || 'Itaú') + '</p>' +
      (lim ? '<div class="bar" style="margin:10px 0 4px"><i style="width:' + Math.min(100, (usado / lim) * 100).toFixed(1) + '%"></i></div><p class="sm">Limite disponível <b>' + fmt(lim - usado) + '</b> de ' + fmt(lim) + '</p>' : '') +
      '<div class="scroll"><table class="stack"><thead><tr><th>Compra</th><th>Parcela</th><th class="n">Valor</th></tr></thead><tbody>' + (itens.map((x) => { const p = pessoaDe(x.l.paraQuem); return '<tr><td data-l="Compra">' + esc(x.l.descricao) + ' <span class="sm mut">' + br(x.l.data) + (p ? ' · para ' + esc(p.nome) : '') + '</span></td><td data-l="Parcela">' + (x.p.de > 1 ? x.p.n + '/' + x.p.de : 'à vista') + '</td><td class="n" data-l="Valor">' + fmt(x.p.valor) + '</td></tr>'; }).join('') || '<tr><td colspan="3" class="mut">Nenhuma compra nesta fatura.</td></tr>') + '</tbody>' + (itens.length ? '<tfoot><tr><td colspan="2">Total</td><td class="n">' + fmt(total) + '</td></tr></tfoot>' : '') + '</table></div>' +
      (prox ? '<p class="sm mut">Na fatura seguinte já entram ' + fmt(prox) + ' de parcelas.</p>' : '') +
      (!pg && total > 0 ? '<button class="pri" data-pagar="' + esc('fatura|' + cart.id + '|' + m) + '">Paguei a fatura</button>' : ''));
  }).join('') : card('<p class="mut">Nenhum cartão cadastrado. Cadastre em Cadastros > Cartões.</p>');
};

// ---------- A receber ----------
montar.receber = () => {
  $('v-receber').innerHTML = '<div class="grid g4" id="rKpis" style="margin-bottom:16px"></div><div class="grid g2" id="rLista"></div><div style="height:16px"></div>' +
    card('<h2>Nova pessoa ou novo valor</h2><form class="form" id="fPessoa"><label class="f">Pessoa<select id="rPessoa"></select></label><label class="f" id="lRNome">Nome da pessoa nova<input id="rNome"></label><label class="f">Quanto ela te deve, fora o cartão (R$, opcional)<input id="rValor" inputmode="decimal"></label><label class="f">Do que é<input id="rDesc" placeholder="Ex.: empréstimo"></label><div class="full"><button class="pri" type="submit">Salvar</button></div><div class="msg full" id="mPessoa"></div></form><p class="sm mut">Compras no cartão para outra pessoa entram aqui sozinhas: em Lançamentos, escolha Cartão de crédito e o campo "Para quem".</p>') +
    '<div style="height:16px"></div>' + card('<h2>Histórico de quitados</h2><div id="rHist"></div>');
  $('rPessoa').onchange = () => $('lRNome').classList.toggle('hide', !!$('rPessoa').value);
  $('fPessoa').onsubmit = async (ev) => {
    ev.preventDefault();
    let pid = $('rPessoa').value; const nome = $('rNome').value.trim(), v = num($('rValor').value);
    if (!pid && !nome) return msg('mPessoa', 'Escolha a pessoa ou digite o nome de uma nova.', false);
    if (!pid) pid = await add('pessoas', { nome });
    if (v > 0) await add('dividas', { pessoaId: pid, valor: r2(v), descricao: $('rDesc').value.trim() || 'Valor emprestado', data: C.hoje() });
    $('fPessoa').reset(); $('lRNome').classList.remove('hide'); msg('mPessoa', 'Salvo.');
  };
  $('v-receber').addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-rec],button[data-quit],button[data-reabre],button[data-apagap]'); if (!b) return;
    const x = aReceber().find((y) => y.p.id === (b.dataset.rec || b.dataset.quit || b.dataset.reabre || b.dataset.apagap));
    if (!x) return;
    if (b.dataset.rec) dialogo('Recebi de ' + x.p.nome, '<p class="sm mut">Falta ' + brl(x.falta) + '. Se entrar menos, o resto continua a receber.</p><label class="f">Valor recebido (R$)<input id="dValor" inputmode="decimal" value="' + String(Math.max(0, x.falta)).replace('.', ',') + '"></label><label class="f">Como<select id="dComo">' + opts([['Itaú|Pix', 'Pix no Itaú'], ['Nubank|Pix', 'Pix no Nubank'], ['Dinheiro|Dinheiro', 'Dinheiro em mãos']]) + '</select></label><label class="f">Data<input id="dData" type="date" value="' + C.hoje() + '"></label>', async () => {
      const v = r2(num($('dValor').value)); if (!(v > 0)) { msg('dMsg', 'Digite o valor.', false); return false; }
      const [banco, forma] = $('dComo').value.split('|');
      await add('lancamentos', { tipo: 'entrada', valor: v, banco, forma, origem: 'Reembolso', recebidoDe: x.p.id, descricao: x.p.nome + ' pagou', data: $('dData').value || C.hoje(), hora: agoraHora() });
    }, 'Confirmar recebimento');
    if (b.dataset.quit) dialogo('Quitar ' + x.p.nome + ' sem dinheiro', '<p class="sm mut">Fecha a dívida de ' + brl(x.falta) + ' e guarda a data de hoje. Não mexe em saldo de banco nenhum e não cria entrada.</p><label class="f">Observação (opcional)<input id="dObs"></label>', async () => {
      await add('quitacoes', { pessoaId: x.p.id, valor: x.falta, data: C.hoje(), obs: $('dObs').value.trim() });
    }, 'Confirmar quitação');
    if (b.dataset.reabre) { const q = x.ultimaQuit; if (q) del('quitacoes', q.id); }
    if (b.dataset.apagap) { if (b.dataset.conf !== '1') { b.dataset.conf = '1'; b.textContent = 'Confirmar remover'; return; } del('pessoas', x.p.id); }
  });
};
atual.receber = () => {
  setOpts($('rPessoa'), S.pessoas.map((p) => [p.id, p.nome]), 'Pessoa nova');
  const h = C.hoje(), lim30 = C.addDias(h, -30);
  const todos = aReceber().sort((a, b) => b.falta - a.falta);
  const abertos = todos.filter((x) => x.falta > 0.004 || (x.total === 0 && !x.ultimaQuit));
  const recentes = todos.filter((x) => x.falta <= 0.004 && x.total > 0 && x.ultimaQuit && x.ultimaQuit.data >= lim30);
  const hist = todos.filter((x) => x.falta <= 0.004 && x.total > 0 && (!x.ultimaQuit || x.ultimaQuit.data < lim30));
  const tot = r2(abertos.reduce((a, x) => a + Math.max(0, x.falta), 0)), venc = r2(abertos.reduce((a, x) => a + x.vencido, 0));
  const kpi = (l, v) => '<div class="card kpi"><div class="l">' + l + '</div><div class="v">' + v + '</div></div>';
  $('rKpis').innerHTML = kpi('Falta receber', fmt(tot)) + kpi('Já venceu', fmt(venc)) + kpi('Pessoas devendo', String(abertos.filter((x) => x.falta > 0).length));
  const cartao = (x, quitado) => card('<div class="h" style="display:flex;justify-content:space-between;gap:8px"><h2 style="margin:0">' + esc(x.p.nome) + '</h2><b class="' + (quitado ? 'ok' : '') + '">' + (quitado ? 'quitado' : fmt(Math.max(0, x.falta))) + '</b></div>' +
    '<p class="sm mut">Total ' + fmt(x.total) + ' · recebido ' + fmt(x.recebido) + (x.quitado ? ' · quitado sem dinheiro ' + fmt(x.quitado) : '') + (x.vencido > 0 && !quitado ? ' · <span class="warn">já venceu ' + fmt(x.vencido) + '</span>' : '') + '</p>' +
    (x.itens.length ? '<details><summary class="sm">Ver ' + x.itens.length + ' itens</summary>' + x.itens.sort((a, b) => a.data.localeCompare(b.data)).map((i) => '<div class="sm" style="display:flex;justify-content:space-between;gap:8px;padding:4px 0"><span>' + esc(i.desc) + ' · ' + br(i.data) + '</span><span>' + fmt(i.valor) + '</span></div>').join('') + '</details>' : '<p class="sm mut">Nada lançado ainda.</p>') +
    '<div class="row" style="margin-top:10px">' + (quitado ? '<button class="mini" data-reabre="' + esc(x.p.id) + '">Reabrir</button>' : (x.falta < 0 ? '<span class="sm mut">Pagou ' + fmt(-x.falta) + ' a mais do que estava lançado.</span>' : '') + (x.falta > 0 ? '<button class="mini pri" data-rec="' + esc(x.p.id) + '">Recebi</button><button class="mini" data-quit="' + esc(x.p.id) + '">Quitar sem dinheiro</button>' : '') + (x.total === 0 ? '<button class="mini lnk" data-apagap="' + esc(x.p.id) + '">Remover pessoa</button>' : '')) + '</div>' +
    (quitado && x.ultimaQuit ? '<p class="sm mut">Quitado em ' + br(x.ultimaQuit.data) + (x.ultimaQuit.obs ? ': ' + esc(x.ultimaQuit.obs) : '') + '</p>' : ''));
  $('rLista').innerHTML = abertos.map((x) => cartao(x, false)).join('') + recentes.map((x) => cartao(x, true)).join('') || card('<p class="mut">Ninguém te deve nada agora.</p>');
  $('rHist').innerHTML = hist.length ? hist.map((x) => '<div class="item" style="margin-bottom:8px"><div class="h"><span>' + esc(x.p.nome) + '</span><span>' + fmt(x.total) + '</span></div><div class="sm mut">' + (x.ultimaQuit ? 'quitado em ' + br(x.ultimaQuit.data) + (x.ultimaQuit.obs ? ': ' + esc(x.ultimaQuit.obs) : '') : 'pago em dinheiro') + '</div></div>').join('') : '<p class="sm mut">Ainda vazio. Uma dívida quitada fica na lista acima por 30 dias e depois vem para cá. Nada é apagado.</p>';
};

// ---------- Cofres e metas ----------
montar.cofres = () => {
  $('v-cofres').innerHTML = '<p class="mut">Cofres guardam dinheiro e não são gasto. As caixinhas dos veículos ficam no Nubank. No Itaú, Investimento, faturas e Guardar próximo mês são marcações do saldo da conta: o dinheiro continua livre, só marcado.</p>' +
    '<div class="grid g2" style="align-items:start"><div id="kLista" class="grid"></div><div class="grid">' +
    card('<h2>Guardar ou tirar</h2><form class="form" id="fMov"><label class="f">Valor (R$)<input id="kValor" inputmode="decimal" required></label><label class="f">Cofre<select id="kCofre"></select></label><label class="f full">Observação<input id="kObs"></label><div class="full row"><button class="pri" type="submit" data-sinal="1">Guardar</button><button type="submit" data-sinal="-1">Tirar</button></div><div class="msg full" id="mMov"></div></form>') +
    card('<h2>Novo cofre ou meta</h2><form class="form" id="fCofre"><label class="f">Nome<input id="kNome" required></label><label class="f">Banco<select id="kBanco"></select></label><label class="f">Tipo<select id="kTipo">' + opts([['caixinha', 'Caixinha do banco'], ['marcado', 'Marcado no saldo da conta']]) + '</select></label><label class="f">Meta (R$, opcional)<input id="kMeta" inputmode="decimal"></label><div class="full"><button class="pri" type="submit">Criar</button></div><div class="msg full" id="mCofre"></div></form>') +
    card('<h2>Últimos movimentos</h2><div id="kMovs"></div>') + '</div></div>';
  let sinal = 1;
  $('fMov').querySelectorAll('button[data-sinal]').forEach((b) => (b.onclick = () => (sinal = +b.dataset.sinal)));
  $('fMov').onsubmit = async (ev) => { ev.preventDefault(); const v = r2(num($('kValor').value)); if (!(v > 0)) return msg('mMov', 'Digite um valor.', false); const id = $('kCofre').value; if (!id) return msg('mMov', 'Crie um cofre primeiro.', false); await add('movimentos', { cofreId: id, valor: sinal * v, data: C.hoje(), obs: $('kObs').value.trim() }); msg('mMov', (sinal > 0 ? 'Guardei ' : 'Tirei ') + brl(v) + '.'); $('kValor').value = ''; $('kObs').value = ''; };
  $('fCofre').onsubmit = async (ev) => { ev.preventDefault(); const nome = $('kNome').value.trim(); if (!nome) return; const meta = num($('kMeta').value); await add('cofres', { nome, banco: $('kBanco').value, tipo: $('kTipo').value, meta: meta > 0 ? r2(meta) : null }); $('fCofre').reset(); msg('mCofre', 'Cofre criado.'); };
  $('v-cofres').addEventListener('click', (ev) => { const b = ev.target.closest('button[data-apagak]'); if (!b) return; if (b.dataset.conf !== '1') { b.dataset.conf = '1'; b.textContent = 'Confirmar remover'; return; } del('cofres', b.dataset.apagak); });
};
atual.cofres = () => {
  setOpts($('kCofre'), S.cofres.map((k) => [k.id, k.nome + ' (' + k.banco + ')']));
  setOpts($('kBanco'), cfg().bancos);
  const tot = r2(S.cofres.reduce((a, k) => a + saldoCofre(k.id), 0));
  $('kLista').innerHTML = card('<div class="kpi"><div class="l">Guardado em cofres e marcações</div><div class="v lime">' + fmt(tot) + '</div></div>') +
    (S.cofres.slice().sort((a, b) => (a.banco || '').localeCompare(b.banco || '') || a.nome.localeCompare(b.nome)).map((k) => { const s = saldoCofre(k.id); const pct = k.meta ? Math.min(100, Math.round((s / k.meta) * 100)) : null; return card('<div class="h" style="display:flex;justify-content:space-between;gap:8px"><span><b>' + esc(k.nome) + '</b><br><span class="sm mut">' + esc(k.banco) + ' · ' + (k.tipo === 'marcado' ? 'marcado no saldo' : 'caixinha') + '</span></span><b>' + fmt(s) + '</b></div>' + (pct !== null ? '<div class="bar" style="margin-top:10px"><i style="width:' + pct + '%"></i></div><div class="sm mut">' + pct + '% de ' + fmt(k.meta) + (k.metaNome ? ' · ' + esc(k.metaNome) : '') + ' · faltam ' + fmt(Math.max(0, k.meta - s)) + '</div>' : '') + (s === 0 && !S.movimentos.some((m) => m.cofreId === k.id) ? '<button class="mini lnk" data-apagak="' + esc(k.id) + '">Remover</button>' : '')); }).join('') || card('<p class="mut">Nenhum cofre ainda.</p>'));
  const movs = S.movimentos.slice().sort((a, b) => (b.data + (b.criadoEm || 0)).localeCompare(a.data + (a.criadoEm || 0))).slice(0, 12);
  $('kMovs').innerHTML = movs.length ? movs.map((m) => { const k = S.cofres.find((x) => x.id === m.cofreId); return '<div class="sm" style="display:flex;justify-content:space-between;gap:8px;padding:6px 0;border-bottom:1px solid var(--line)"><span>' + br(m.data) + ' · ' + esc(k ? k.nome : 'Cofre removido') + (m.obs ? ' · ' + esc(m.obs) : '') + '</span><span class="' + (m.valor < 0 ? 'neg' : 'ok') + '">' + (m.valor > 0 ? '+' : '') + fmt(m.valor) + '</span></div>'; }).join('') : '<p class="sm mut">Nenhum movimento ainda.</p>';
};

// ---------- Dados ----------
montar.dados = () => {
  $('v-dados').innerHTML = '<div class="grid g4" id="dKpis" style="margin-bottom:16px"></div><div class="grid g2">' +
    card('<h2>Entrou x saiu, mês a mês</h2><p class="sm mut">Últimos 6 meses financeiros até o fim do período. Verde entrou, rosa saiu.</p><div id="dBarras"></div>') +
    card('<h2>Gastos por categoria</h2><p class="sm mut">No período, do maior para o menor.</p><div id="dCats"></div>') +
    card('<h2>Despesas fixas x variáveis</h2><p class="sm mut">Fixas: contas do Itaú, parcelados e consórcio. Variáveis: categorias do dia a dia.</p><div id="dFV"></div>') +
    card('<h2>De onde veio o dinheiro</h2><div id="dOrig"></div>') +
    card('<h2>Metas do ano</h2><div id="dMetas"></div>') +
    card('<h2>Saídas por banco</h2><div id="dBancos"></div>') + '</div>';
};
const hbars = (rows) => { const max = Math.max(1, ...rows.map((r) => r.v)); return rows.length ? rows.map((r) => '<div class="hbar"><span>' + esc(r.n) + '</span><div class="bar"><i style="width:' + Math.max(1.5, (r.v / max) * 100).toFixed(1) + '%;background:' + esc(r.c || 'var(--lime)') + '"></i></div><span>' + fmt(r.v) + '</span></div>').join('') : '<p class="sm mut">Nada no período.</p>'; };
atual.dados = (per) => {
  const sai = saidas(), ent = entradas();
  const doPer = sai.filter((s) => naChave(per, chaveD(s.data))), entPer = ent.filter((l) => naChave(per, chaveL(l)));
  const E = r2(entPer.reduce((a, l) => a + l.valor, 0)), Sa = r2(doPer.reduce((a, s) => a + s.valor, 0));
  const kpi = (l, v, c = '') => '<div class="card kpi"><div class="l">' + l + '</div><div class="v ' + c + '">' + v + '</div></div>';
  $('dKpis').innerHTML = kpi('Entrou no período', fmt(E)) + kpi('Saiu no período', fmt(Sa)) + kpi('Sobrou', fmt(E - Sa), E - Sa < 0 ? 'neg' : 'lime') + kpi('Gasto médio por mês', fmt(Sa / per.chaves.length));
  const ult = per.chaves[per.chaves.length - 1];
  const ks = Array.from({ length: 6 }, (_, i) => C.somaMes(ult, i - 5));
  const vals = ks.map((k) => ({ k, e: r2(ent.filter((l) => chaveL(l) === k).reduce((a, l) => a + l.valor, 0)), s: r2(sai.filter((x) => chaveD(x.data) === k).reduce((a, x) => a + x.valor, 0)) }));
  const mx = Math.max(1, ...vals.flatMap((v) => [v.e, v.s]));
  $('dBarras').innerHTML = '<div class="vbars">' + vals.map((v) => '<div class="m" title="' + esc(C.MESES[+v.k.slice(5) - 1] + ': entrou ' + brl(v.e) + ', saiu ' + brl(v.s)) + '"><div class="bs"><i style="height:' + ((v.e / mx) * 100).toFixed(1) + '%"></i><i class="s" style="height:' + ((v.s / mx) * 100).toFixed(1) + '%"></i></div><span class="sm mut">' + C.MES_CURTO[+v.k.slice(5) - 1] + '</span></div>').join('') + '</div>' +
    '<div class="sm" style="margin-top:8px">' + vals.map((v) => '<div style="display:flex;justify-content:space-between;gap:8px"><span class="mut">' + C.MESES[+v.k.slice(5) - 1] + '</span><span>+' + fmt(v.e) + ' / -' + fmt(v.s) + ' = <b class="' + (v.e - v.s < 0 ? 'neg' : '') + '">' + fmt(v.e - v.s) + '</b></span></div>').join('') + '</div>';
  const porCat = {};
  doPer.forEach((s) => { const k = s.catId || '_parc'; porCat[k] = (porCat[k] || 0) + s.valor; });
  $('dCats').innerHTML = hbars(Object.entries(porCat).map(([k, v]) => { const c = catDe(k); return { n: k === '_parc' ? 'Parcelados' : c ? c.nome : 'Sem categoria', v: r2(v), c: c && c.cor }; }).sort((a, b) => b.v - a.v));
  const fixa = (s) => !s.catId || (catDe(s.catId) || {}).fixa || (catDe(s.catId) || {}).banco === 'Itaú';
  const F = r2(doPer.filter(fixa).reduce((a, s) => a + s.valor, 0)), Vv = r2(Sa - F);
  $('dFV').innerHTML = hbars([{ n: 'Fixas', v: F, c: '#60A5FA' }, { n: 'Variáveis', v: Vv, c: '#F472B6' }]) + (E > 0 ? '<p class="sm mut">As fixas levam ' + Math.round((F / E) * 100) + '% do que entrou.</p>' : '');
  const porO = {}; entPer.forEach((l) => { const o = l.adiantamento ? 'Salário (vale)' : l.origem || 'Outra entrada'; porO[o] = (porO[o] || 0) + l.valor; });
  $('dOrig').innerHTML = hbars(Object.entries(porO).map(([n, v]) => ({ n, v: r2(v) })).sort((a, b) => b.v - a.v));
  const porB = {}; doPer.forEach((s) => { const b = ehCredito(s.l) ? 'Cartão ' + s.l.banco : s.banco || '?'; porB[b] = (porB[b] || 0) + s.valor; });
  $('dBancos').innerHTML = hbars(Object.entries(porB).map(([n, v]) => ({ n, v: r2(v) })).sort((a, b) => b.v - a.v));
  // Metas anuais de entrada (ano civil do período).
  const ano = per.chaves[per.chaves.length - 1].slice(0, 4), g = cfg();
  const doAno = ent.filter((l) => chaveL(l).startsWith(ano));
  const soma = (f) => r2(doAno.filter(f).reduce((a, l) => a + l.valor, 0));
  const sal = soma((l) => l.origem === 'Salário'), alu = soma((l) => l.origem === 'Aluguel'), ext = soma((l) => l.origem === 'Renda extra');
  const metas = [['Salário', sal, g.metas.sal], ['Aluguel', alu, g.metas.alu], ['Renda extra', ext, g.metas.ext], ['Total', sal + alu + ext, (g.metas.sal || 0) + (g.metas.alu || 0) + (g.metas.ext || 0)]];
  const mesesPassados = Math.max(1, doAno.length ? new Set(doAno.map(chaveL)).size : 1);
  $('dMetas').innerHTML = metas.map(([n, v, m]) => { const pct = m ? Math.round((v / m) * 100) : 0; const proj = r2((v / mesesPassados) * 12); return '<div style="margin:10px 0"><div style="display:flex;justify-content:space-between;gap:8px"><span>' + n + ' em ' + ano + '</span><span><b>' + fmt(v) + '</b> de ' + fmt(m || 0) + ' · ' + pct + '%</span></div><div class="bar"><i style="width:' + Math.min(100, pct) + '%"></i></div>' + (m && v ? '<div class="sm mut">No ritmo atual, chega a ' + fmt(proj) + ' no ano (' + (proj >= m ? '<span class="ok">bate a meta</span>' : '<span class="warn">fica abaixo</span>') + ').</div>' : '') + '</div>'; }).join('') + '<p class="sm mut">Mude as metas em Cadastros > Entradas do mês.</p>';
};

// ---------- Cadastros ----------
montar.cadastros = () => {
  $('v-cadastros').innerHTML = '<div class="grid g2" style="align-items:start">' +
    card('<h2>Categorias</h2><p class="sm mut">Mude o orçamento direto na tabela; salva sozinho ao sair do campo.</p><div class="scroll"><table id="cCats"></table></div><h3 style="margin-top:16px">Nova categoria</h3><form class="form" id="fCat2"><label class="f">Nome<input id="ccNome" required></label><label class="f">Banco<select id="ccBanco"></select></label><label class="f">Orçamento do mês (R$)<input id="ccOrc" inputmode="decimal"></label><label class="chk"><input type="checkbox" id="ccFixa"> Conta fixa</label><div class="full"><button class="pri" type="submit">Criar categoria</button></div><div class="msg full" id="mCat2"></div></form>') +
    '<div class="grid">' +
    card('<h2>Contas mensais</h2><div id="cContas"></div><h3 style="margin-top:16px">Nova conta mensal</h3><form class="form" id="fConta"><label class="f">Nome da conta<input id="coNome" required></label><label class="f">Valor do mês (R$)<input id="coValor" inputmode="decimal"></label><label class="f">Dia do vencimento<input id="coDia" type="number" min="1" max="31" inputmode="numeric"></label><label class="f">Paga pelo<select id="coBanco"></select></label><label class="f">Categoria<select id="coCat"></select></label><label class="f">Total de parcelas (se tiver)<input id="coParc" type="number" min="1" inputmode="numeric"></label><label class="f">Parcela deste mês<input id="coParcIni" type="number" min="1" inputmode="numeric"></label><label class="chk"><input type="checkbox" id="coVar"> Valor muda todo mês</label><div class="full"><button class="pri" type="submit">Cadastrar conta</button></div><div class="msg full" id="mConta"></div></form>') +
    card('<h2>Cartões de crédito</h2><div id="cCartoes"></div><h3 style="margin-top:16px">Novo cartão</h3><form class="form" id="fCartao"><label class="f">Nome<input id="caNome" required placeholder="Cartão Inter"></label><label class="f">Banco<select id="caBanco"></select></label><label class="f">Bandeira<select id="caBand">' + opts(['Visa', 'Mastercard', 'Elo', 'American Express', 'Hipercard']) + '</select></label><label class="f">Dia que vence<input id="caVenc" type="number" min="1" max="31" value="8"></label><label class="f">Limite (R$)<input id="caLim" inputmode="decimal"></label><div class="full"><button class="pri" type="submit">Salvar cartão</button></div><div class="msg full" id="mCartao"></div></form><p class="sm mut">Os cartões fecham no último dia do mês e as parcelas entram no dia 1.</p>') +
    '</div>' +
    card('<h2>Entradas do mês</h2><form class="form" id="fEnt"><label class="f">Salário previsto (R$)<input id="eSal" inputmode="decimal"></label><label class="f">Salário cai no<select id="eUtil">' + opts([3, 4, 5, 6, 7].map((n) => [String(n), n + 'º dia útil'])) + '</select></label><label class="f">Vale (R$)<input id="eVale" inputmode="decimal"></label><label class="f">Dia do vale<input id="eValeDia" type="number" min="1" max="31"></label><label class="f">Aluguel (R$)<input id="eAlu" inputmode="decimal"></label><label class="f">Dia do aluguel<input id="eAluDia" type="number" min="1" max="31"></label><label class="f full">Quem paga o aluguel<input id="eAluPag"></label><label class="f">Meta do ano: salário<input id="eMSal" inputmode="decimal"></label><label class="f">Meta do ano: aluguel<input id="eMAlu" inputmode="decimal"></label><label class="f">Meta do ano: renda extra<input id="eMExt" inputmode="decimal"></label><div class="full"><button class="pri" type="submit">Salvar</button></div><div class="msg full" id="mEnt"></div></form><p class="sm mut">Salário, vale e aluguel caem no Itaú. O sábado conta como dia útil para o salário.</p>') +
    card('<h2>Bancos e formas de pagamento</h2><div id="cBancos" class="chips" style="margin-bottom:8px"></div><form class="row" id="fBanco"><label class="f">Novo banco ou conta<input id="bNome"></label><button type="submit">Adicionar</button></form><div id="cFormas" class="chips" style="margin:12px 0 8px"></div><form class="row" id="fForma2"><label class="f">Nova forma de pagamento<input id="fpNome"></label><button type="submit">Adicionar</button></form><div class="msg" id="mBanco"></div>') +
    '</div>';
  $('v-cadastros').insertAdjacentHTML('beforeend', '<div style="height:16px"></div>' + card('<h2>Sua conta</h2><p class="sm mut">E-mail: <span id="contaEmail"></span></p><p class="sm mut" style="word-break:break-all">ID da conta: <code id="contaUid"></code></p><button class="mini" id="bCopiaUid">Copiar ID</button> <span class="msg" id="mUid"></span><p class="sm mut" style="margin-top:8px">Esse ID serve para tornar alguém administrador. Ele não é senha e não dá acesso aos seus lançamentos.</p>'));
  $('contaEmail').textContent = user.email || ''; $('contaUid').textContent = user.uid;
  $('bCopiaUid').onclick = async () => { try { await navigator.clipboard.writeText(user.uid); msg('mUid', 'Copiado.'); } catch { msg('mUid', 'Não deu para copiar. Selecione o ID e copie.', false); } };
  const gravaCfg = (patch) => put('config', 'geral', patch);
  $('fCat2').onsubmit = async (ev) => { ev.preventDefault(); const nome = $('ccNome').value.trim(); if (!nome) return; if (S.categorias.some((c) => c.nome.toLowerCase() === nome.toLowerCase())) return msg('mCat2', 'Já existe uma categoria com esse nome.', false); await add('categorias', { nome, banco: $('ccBanco').value, orcamento: r2(num($('ccOrc').value) || 0), fixa: $('ccFixa').checked, cor: CORES[S.categorias.length % CORES.length], ordem: 50 }); $('fCat2').reset(); msg('mCat2', 'Categoria criada. Ela já aparece no Painel e em Lançamentos.'); };
  $('cCats').addEventListener('change', async (ev) => { const i = ev.target; const id = i.dataset.id; if (!id) return; if (i.dataset.k === 'orcamento') { const v = num(i.value); if (!(v >= 0)) return; await put('categorias', id, { orcamento: r2(v) }); } if (i.dataset.k === 'banco') await put('categorias', id, { banco: i.value }); });
  const apagar = (sel, col, emUso) => $(sel).addEventListener('click', async (ev) => { const b = ev.target.closest('button[data-del]'); if (!b) return; const motivo = emUso && emUso(b.dataset.del); if (motivo) { b.textContent = motivo; b.disabled = true; return; } if (b.dataset.conf !== '1') { b.dataset.conf = '1'; b.textContent = 'Confirmar'; b.classList.add('dng'); return; } await del(col, b.dataset.del); });
  apagar('cCats', 'categorias', (id) => (S.lancamentos.some((l) => l.categoriaId === id) ? 'Tem lançamentos' : ''));
  apagar('cContas', 'contas'); apagar('cCartoes', 'cartoes', (id) => (S.lancamentos.some((l) => l.cartaoId === id) ? 'Tem compras' : ''));
  $('fConta').onsubmit = async (ev) => { ev.preventDefault(); const nome = $('coNome').value.trim(), dia = parseInt($('coDia').value, 10); if (!nome || !(dia >= 1 && dia <= 31)) return msg('mConta', 'Preencha o nome e o dia do vencimento.', false); const tp = parseInt($('coParc').value, 10); await add('contas', { nome, valor: r2(num($('coValor').value) || 0), dia, banco: $('coBanco').value, categoriaId: $('coCat').value || null, variavel: $('coVar').checked, inicio: C.mesCal(C.hoje()), ...(tp > 0 ? { totalParcelas: tp, parcelaInicial: parseInt($('coParcIni').value, 10) || 1 } : {}) }); $('fConta').reset(); msg('mConta', 'Conta cadastrada. Ela já aparece no Quadro de contas.'); };
  $('cContas').addEventListener('change', async (ev) => { const i = ev.target; if (i.dataset.k === 'valor') { const v = num(i.value); if (v >= 0) await put('contas', i.dataset.id, { valor: r2(v) }); } });
  $('fCartao').onsubmit = async (ev) => { ev.preventDefault(); const nome = $('caNome').value.trim(); if (!nome) return; await add('cartoes', { nome, banco: $('caBanco').value, bandeira: $('caBand').value, diaVenc: parseInt($('caVenc').value, 10) || 8, limite: r2(num($('caLim').value) || 0), pagaPor: 'Itaú' }); $('fCartao').reset(); $('caVenc').value = 8; msg('mCartao', 'Cartão salvo.'); };
  $('fEnt').onsubmit = async (ev) => { ev.preventDefault(); const g = cfg(); const n = (id) => r2(num($(id).value) || 0); await gravaCfg({ nUtil: +$('eUtil').value, salario: { ...g.salario, valor: n('eSal') }, vale: { ...g.vale, valor: n('eVale'), dia: parseInt($('eValeDia').value, 10) || 15 }, aluguel: { ...g.aluguel, valor: n('eAlu'), dia: parseInt($('eAluDia').value, 10) || 5, pagador: $('eAluPag').value.trim() }, metas: { sal: n('eMSal'), alu: n('eMAlu'), ext: n('eMExt') } }); entPreenchido = false; msg('mEnt', 'Salvo.'); };
  $('fBanco').onsubmit = async (ev) => { ev.preventDefault(); const n = $('bNome').value.trim(); if (!n) return; const b = cfg().bancos; if (b.includes(n)) return msg('mBanco', 'Esse já existe.', false); await gravaCfg({ bancos: b.concat(n) }); $('bNome').value = ''; msg('mBanco', 'Banco adicionado.'); };
  $('fForma2').onsubmit = async (ev) => { ev.preventDefault(); const n = $('fpNome').value.trim(); if (!n) return; const f = cfg().formas; if (f.includes(n)) return msg('mBanco', 'Essa já existe.', false); await gravaCfg({ formas: f.concat(n) }); $('fpNome').value = ''; msg('mBanco', 'Forma de pagamento adicionada.'); };
};
let entPreenchido = false;
atual.cadastros = () => {
  const g = cfg();
  ['ccBanco', 'coBanco', 'caBanco'].forEach((id) => setOpts($(id), g.bancos));
  setOpts($('coCat'), catsOrd().map((c) => [c.id, c.nome]), 'Sem categoria');
  const foco = document.activeElement && document.activeElement.closest && document.activeElement.closest('#cCats,#cContas');
  if (!foco) {
    $('cCats').innerHTML = '<thead><tr><th>Categoria</th><th>Banco</th><th class="n">Orçamento</th><th></th></tr></thead><tbody>' + catsOrd().map((c) => '<tr><td><span class="dot" style="background:' + esc(c.cor || '#A3A3A3') + '"></span>' + esc(c.nome) + (c.fixa ? ' <span class="sm mut">fixa</span>' : '') + '</td><td><select data-id="' + esc(c.id) + '" data-k="banco" aria-label="Banco de ' + esc(c.nome) + '">' + opts(g.bancos, c.banco) + '</select></td><td class="n"><input data-id="' + esc(c.id) + '" data-k="orcamento" inputmode="decimal" style="width:110px;text-align:right" value="' + esc(String(c.orcamento || 0).replace('.', ',')) + '" aria-label="Orçamento de ' + esc(c.nome) + '"></td><td><button class="mini lnk" data-del="' + esc(c.id) + '">Remover</button></td></tr>').join('') + '</tbody>';
    $('cContas').innerHTML = S.contas.length ? '<div class="scroll"><table><thead><tr><th>Conta</th><th>Dia</th><th class="n">Valor</th><th></th></tr></thead><tbody>' + S.contas.slice().sort((a, b) => (a.dia || 0) - (b.dia || 0)).map((k) => '<tr><td>' + esc(k.nome) + (k.totalParcelas ? ' <span class="sm mut">' + k.totalParcelas + ' parcelas</span>' : '') + '<br><span class="sm mut">' + esc(k.banco) + (k.variavel ? ' · valor muda' : '') + '</span></td><td>' + (k.dia || '') + '</td><td class="n"><input data-id="' + esc(k.id) + '" data-k="valor" inputmode="decimal" style="width:110px;text-align:right" value="' + esc(String(k.valor || 0).replace('.', ',')) + '" aria-label="Valor de ' + esc(k.nome) + '"></td><td><button class="mini lnk" data-del="' + esc(k.id) + '">Remover</button></td></tr>').join('') + '</tbody></table></div>' : '<p class="sm mut">Nenhuma conta mensal.</p>';
  }
  $('cCartoes').innerHTML = S.cartoes.length ? S.cartoes.map((c) => '<div class="item" style="margin-bottom:8px"><div class="h"><span>' + esc(c.nome) + '</span><span class="sm">' + esc(c.bandeira || '') + '</span></div><div class="sm mut">' + esc(c.banco) + ' · fecha no último dia · vence dia ' + (c.diaVenc || 8) + ' · limite ' + fmt(c.limite || 0) + '</div><div><button class="mini lnk" data-del="' + esc(c.id) + '">Remover</button></div></div>').join('') : '<p class="sm mut">Nenhum cartão.</p>';
  $('cBancos').innerHTML = g.bancos.map((b) => '<span class="chip">' + esc(b) + '</span>').join('');
  $('cFormas').innerHTML = g.formas.map((b) => '<span class="chip">' + esc(b) + '</span>').join('');
  if (!entPreenchido && ui.carregou) {
    entPreenchido = true;
    const v = (x) => (x ? String(x).replace('.', ',') : '');
    $('eSal').value = v(g.salario.valor); $('eUtil').value = String(g.nUtil); $('eVale').value = v(g.vale.valor); $('eValeDia').value = g.vale.dia; $('eAlu').value = v(g.aluguel.valor); $('eAluDia').value = g.aluguel.dia; $('eAluPag').value = g.aluguel.pagador || ''; $('eMSal').value = v(g.metas.sal); $('eMAlu').value = v(g.metas.alu); $('eMExt').value = v(g.metas.ext);
  }
};

// ---------- Administração ----------
// Só aparece para quem tem documento em admins/{seu id}. Quem decide isso de verdade são as regras do Firestore:
// sem ser administrador, o servidor recusa ler a lista de pessoas e mexer na lista de administradores.
const AD = { admins: [], usuarios: [], erro: '' };
const quando = (ms) => (ms ? new Date(ms).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '');
montar.admin = () => {
  $('v-admin').innerHTML = '<div id="adErro"></div><div class="grid g2" style="align-items:start">' +
    card('<h2>Administradores</h2><p class="sm mut">Quem está aqui abre esta área. Você não pode tirar a si mesmo, para o Aurion nunca ficar sem administrador.</p><div id="adLista"></div><div class="msg" id="mAd"></div>') +
    card('<h2>Pessoas que já entraram</h2><p class="sm mut">Para tornar alguém administrador, a pessoa entra uma vez no Aurion com a conta Google dela e aparece aqui. Administradores veem só esta lista: os lançamentos de cada pessoa continuam visíveis só para ela.</p><div id="adUsu"></div><div class="msg" id="mUsu"></div>') +
    '</div>';
  const confirma = (b, texto) => { if (b.dataset.conf === '1') return true; b.dataset.conf = '1'; b.textContent = texto; b.classList.add('dng'); return false; };
  $('adLista').addEventListener('click', async (ev) => {
    const b = ev.target.closest('button[data-tira]'); if (!b) return;
    if (b.dataset.tira === user.uid) return;
    if (!confirma(b, 'Confirmar tirar')) return;
    b.disabled = true;
    try { await db.tirarAdmin(b.dataset.tira); msg('mAd', 'Administrador removido.'); } catch (e) { b.disabled = false; msg('mAd', erroAdmin(e), false); }
  });
  $('adUsu').addEventListener('click', async (ev) => {
    const b = ev.target.closest('button[data-poe]'); if (!b) return;
    const u = AD.usuarios.find((x) => x.id === b.dataset.poe); if (!u) return;
    if (!confirma(b, 'Confirmar')) return;
    b.disabled = true;
    try { await db.criarAdmin(user.uid, u.id, u.email || ''); msg('mUsu', (u.email || 'A pessoa') + ' agora é administrador.'); } catch (e) { b.disabled = false; msg('mUsu', erroAdmin(e), false); }
  });
};
const erroAdmin = (e) => (String(e && e.code).includes('permission') ? 'O Firestore recusou. Confira se as regras novas foram publicadas e se você ainda é administrador.' : 'Não deu certo: ' + ((e && e.message) || e));
atual.admin = () => {
  if (!$('adLista')) return;
  $('adErro').innerHTML = AD.erro ? '<div class="alert r">' + esc(AD.erro) + '</div>' : '';
  const emailDe = (id) => (AD.usuarios.find((u) => u.id === id) || {}).email;
  const ehAdm = new Set(AD.admins.map((a) => a.id));
  $('adLista').innerHTML = AD.admins.length ? '<div class="scroll"><table class="stack"><thead><tr><th>Conta</th><th>Desde</th><th></th></tr></thead><tbody>' +
    AD.admins.slice().sort((a, b) => (a.adicionadoEm || 0) - (b.adicionadoEm || 0)).map((a) => '<tr><td data-l="Conta">' + esc(a.email || emailDe(a.id) || a.id) + (a.id === user.uid ? ' <span class="sm lime">você</span>' : '') + '</td><td data-l="Desde">' + esc(quando(a.adicionadoEm) || 'primeiro') + '</td><td>' + (a.id === user.uid ? '' : '<button class="mini lnk" data-tira="' + esc(a.id) + '">Tirar</button>') + '</td></tr>').join('') + '</tbody></table></div>' : '<p class="sm mut">Carregando…</p>';
  const us = AD.usuarios.slice().sort((a, b) => (b.ultimoAcesso || 0) - (a.ultimoAcesso || 0));
  $('adUsu').innerHTML = us.length ? '<div class="scroll"><table class="stack"><thead><tr><th>Pessoa</th><th>Último acesso</th><th></th></tr></thead><tbody>' +
    us.map((u) => '<tr><td data-l="Pessoa">' + esc(u.nome || '') + (u.nome ? '<br>' : '') + '<span class="sm mut">' + esc(u.email || u.id) + '</span></td><td data-l="Último acesso">' + esc(quando(u.ultimoAcesso)) + '</td><td>' + (ehAdm.has(u.id) ? '<span class="sm mut">administrador</span>' : '<button class="mini" data-poe="' + esc(u.id) + '">Tornar administrador</button>') + '</td></tr>').join('') + '</tbody></table></div>' : '<p class="sm mut">Ninguém ainda.</p>';
};
async function ligarAdmin(u) {
  try { await db.perfil(u); } catch (e) { console.warn('perfil', e && e.code); }
  if (user !== u) return;
  const sim = await db.souAdmin(u.uid);
  if (user !== u) return;
  ui.admin = sim; mostrarAdmin();
  if (!sim) { if (ui.aba === 'admin') irPara('painel'); return; }
  const falhou = (e) => { AD.erro = erroAdmin(e); atualizar(); };
  cancelar.push(db.ouvirTopo('admins', (arr) => { AD.admins = arr; AD.erro = ''; if (!arr.some((a) => a.id === u.uid)) { ui.admin = false; mostrarAdmin(); if (ui.aba === 'admin') irPara('painel'); } atualizar(); }, falhou));
  cancelar.push(db.ouvirTopo('usuarios', (arr) => { AD.usuarios = arr; atualizar(); }, falhou));
}

// ---------- Início ----------
async function comecar() {
  try { db = await iniciar(); }
  catch (e) { $('raiz').innerHTML = '<div class="login"><div class="alert r">Não consegui abrir o Aurion: ' + esc(e.message) + '. Confira a internet e recarregue a página.</div></div>'; return; }
  db.onUser((u) => {
    cancelar.forEach((f) => { try { f && f(); } catch { } }); cancelar = [];
    COLS.forEach((c) => (S[c] = []));
    user = u; ui.carregou = false; ui.admin = false; entPreenchido = false; AD.admins = []; AD.usuarios = []; AD.erro = '';
    if (!u) return telaLogin();
    montarApp();
    ligarAdmin(u);
    let faltam = new Set(COLS);
    const tempo = setTimeout(() => { if (!ui.carregou) $('avisoTeste').insertAdjacentHTML('beforeend', '<div class="alert">Os dados estão demorando para chegar. Confira a internet.</div>'); }, 10000);
    for (const col of COLS) {
      cancelar.push(db.ouvir(u.uid, col, (arr) => {
        S[col] = arr;
        if (faltam.delete(col) && faltam.size === 0) { ui.carregou = true; clearTimeout(tempo); }
        atualizar();
      }, (err) => {
        clearTimeout(tempo);
        const perm = String(err && err.code).includes('permission');
        $('avisoTeste').innerHTML = '<div class="alert r">' + (perm ? 'O Firestore recusou o acesso. Confira se as regras do Firestore foram publicadas (arquivo firestore.rules).' : 'Erro ao ler os dados: ' + esc(err.message)) + '</div>';
      }));
    }
  });
}
comecar();
