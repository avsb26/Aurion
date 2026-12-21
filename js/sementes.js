// Cadastros iniciais do Aurion, tirados das decisões do Arthur (20 e 21/12/2026).
// Só são gravados quando ele aperta "Começar com meus cadastros". Tudo pode ser editado depois.
export const CORES = ['#C6F432', '#60A5FA', '#F472B6', '#A78BFA', '#2DD4BF', '#FB923C', '#E5E5E5', '#FACC15', '#F87171', '#34D399', '#93C5FD', '#FDA4AF'];

export function sementes(chaveAtual) {
  const itens = [];
  const cat = (id, nome, banco, orcamento, cor, extra = {}) => itens.push({ nome: 'categorias', id, obj: { nome, banco, orcamento, cor, ...extra } });
  // Nubank: categorias do dia a dia (orçamentos cheios, como na planilha).
  [['alim', 'Alimentação', 900], ['moto', 'Moto (Titan 160)', 385], ['nam', 'Namorada', 250], ['corte', 'Corte de cabelo', 105],
   ['limp', 'Limpeza', 80], ['hig', 'Higiene', 80], ['uber', 'Uber/transporte', 50], ['fut', 'Futebol', 30]]
    .forEach(([id, n, o], i) => cat(id, n, 'Nubank', o, CORES[i], { ordem: i }));
  // Itaú: contas fixas do mês.
  [['psi', 'Psicóloga', 400], ['agua', 'Água e luz (casa)', 450], ['cel', 'Celular', 80], ['treino', 'Treino funcional', 75], ['stream', 'Streaming (Netflix/HBO)', 60]]
    .forEach(([id, n, o], i) => cat(id, n, 'Itaú', o, '#A3A3A3', { ordem: i, fixa: true }));
  cat('virtus', 'Consórcio Virtus', 'Itaú', 0, '#A3A3A3', { ordem: 9, fixa: true });

  const mesAtual = new Date().getFullYear() + '-' + String(new Date().getMonth() + 1).padStart(2, '0');
  const conta = (id, nome, valor, dia, categoriaId, extra = {}) => itens.push({ nome: 'contas', id, obj: { nome, valor, dia, banco: 'Itaú', categoriaId, inicio: mesAtual, ...extra } });
  conta('psi', 'Psicóloga', 400, 10, 'psi');
  conta('agua', 'Água e luz (casa)', 450, 28, 'agua', { variavel: true });
  conta('cel', 'Celular', 80, 20, 'cel', { variavel: true });
  conta('treino', 'Treino funcional', 75, 7, 'treino');
  conta('stream', 'Streaming (Netflix/HBO)', 60, 6, 'stream');
  conta('virtus', 'Consórcio Virtus', 1303.74, 10, 'virtus', { totalParcelas: 80, parcelaInicial: 2, inicio: '2026-12' });

  itens.push({ nome: 'cartoes', id: 'itau', obj: { nome: 'Cartão Itaú', banco: 'Itaú', bandeira: 'Visa', diaVenc: 8, limite: 10000, pagaPor: 'Itaú' } });
  itens.push({ nome: 'cartoes', id: 'nubank', obj: { nome: 'Cartão Nubank', banco: 'Nubank', bandeira: 'Mastercard', diaVenc: 8, limite: 10000, pagaPor: 'Itaú' } });

  ['João Pedro', 'Ana Gabriela', 'Angelo', 'Marcelino'].forEach((n, i) => itens.push({ nome: 'pessoas', id: 'p' + i, obj: { nome: n } }));

  const cof = (id, nome, banco, tipo, extra = {}) => itens.push({ nome: 'cofres', id, obj: { nome, banco, tipo, ...extra } });
  cof('uno-fin', 'Uno - financiamento', 'Nubank', 'caixinha', { meta: 30000, metaNome: 'Compra do Uno Sporting' });
  cof('uno-man', 'Uno - manutenção/IPVA', 'Nubank', 'caixinha');
  cof('titan-man', 'Titan 160 - manutenção/IPVA', 'Nubank', 'caixinha');
  cof('virtus-man', 'Virtus - manutenção/IPVA', 'Nubank', 'caixinha');
  cof('investimento', 'Investimento', 'Itaú', 'marcado');
  cof('fatura-itau', 'Fatura do cartão Itaú', 'Itaú', 'marcado');
  cof('fatura-nubank', 'Fatura do cartão Nubank', 'Itaú', 'marcado');
  cof('guardar', 'Guardar próximo mês', 'Itaú', 'marcado');

  itens.push({ nome: 'config', id: 'geral', obj: {
    nUtil: 5, bancos: ['Nubank', 'Itaú', 'Dinheiro'],
    salario: { valor: 0, banco: 'Itaú' }, vale: { valor: 893.72, dia: 15, banco: 'Itaú' },
    aluguel: { valor: 450, dia: 5, banco: 'Itaú', pagador: '' },
    metas: { sal: 50000, alu: 5400, ext: 15000 }, inicio: chaveAtual
  } });
  return itens;
}
