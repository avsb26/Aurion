# Aurion

Mini app de finanças pessoais. É um site (PWA) que abre no computador e no celular e pode ficar na tela inicial como um aplicativo. Login com a conta Google e dados guardados no Firebase (Cloud Firestore). Funciona só online.

## O que tem nesta primeira versão

- **Painel:** entradas, saídas, a pagar e sobra prevista do mês financeiro (do dia seguinte ao salário até o próximo salário, no 5º dia útil com sábado contando). Categorias do Nubank (orçado x gasto, pode ficar negativo, com botão para cobrir com o Investimento), categorias do Itaú, quadro de contas resumido, quanto transferir do Nubank para o Itaú e cofres.
- **Lançamentos:** gasto ou entrada com valor, categoria, forma de pagamento separada do banco, parcelas no crédito, "para quem" (compra para outra pessoa vira a receber), descrição, data e hora. Editar e excluir. Caixinha para escrever ou falar a frase ("gastei 30 no Uber"), sem IA paga.
- **Quadro de contas:** atrasadas, vence hoje, próximos 21 dias e pagas, com o botão Paguei. Entradas previstas (salário, vale no dia 15, aluguel) com o botão Caiu e aviso quando atrasa.
- **Cartões e faturas:** fatura por mês (fecha no último dia, parcelas no dia 1, vence dia 8), limite disponível e Paguei a fatura.
- **A receber:** por pessoa, com Recebi, Quitar sem dinheiro e histórico de quitados.
- **Cofres e metas:** caixinhas dos veículos, marcações do Itaú, guardar e tirar, meta com barra de progresso.
- **Dados:** entrou x saiu por mês, gastos por categoria, fixas x variáveis, de onde veio o dinheiro, metas do ano e saídas por banco.
- **Cadastros:** categorias e orçamentos, contas mensais (com contador de parcelas, como o consórcio Virtus), cartões, entradas do mês e metas, bancos e formas de pagamento.
- Filtro de período em todas as abas: mês financeiro, trimestre, ano ou de/até.

Na primeira vez, o Painel oferece o botão **Começar com meus cadastros**, que cria as categorias, contas, cartões, pessoas e cofres combinados. Tudo pode ser mudado depois.

## Como os dados ficam guardados

Cada pessoa que entra com o Google tem os próprios dados em `users/{id da pessoa}/...` no Firestore. As regras em `firestore.rules` deixam cada pessoa ler e gravar só o que é dela. Os dados de `js/firebase-config.js` não são senha; quem protege os lançamentos é o login com as regras.

## Colocar o site no ar pelo GitHub Pages (sem instalar nada)

1. No GitHub, abra o repositório **aurion** e clique em **Settings**.
2. No menu da esquerda, clique em **Pages**.
3. Em **Branch**, escolha **main** e a pasta **/ (root)** e clique em **Save**.
4. Depois de um ou dois minutos, o endereço aparece no topo da página. Deve ser `https://avsb26.github.io/aurion/`.
5. No Firebase, abra **Authentication > Configurações > Domínios autorizados**, clique em **Adicionar domínio** e coloque `avsb26.github.io`.

## Ou pelo Firebase Hosting (precisa do Node.js no computador)

1. Instale o Node.js (versão LTS) em nodejs.org.
2. Baixe este repositório (botão **Code > Download ZIP**) e descompacte.
3. Abra o terminal dentro da pasta e rode `npx firebase-tools login` e depois `npx firebase-tools deploy --only hosting`.
4. O site fica em `https://controle-financeiro-2fe29.web.app`. Esse endereço já vem liberado no login.

## Área de administração

A aba **Administração** só aparece para administradores. Quem decide isso são as regras do Firestore (arquivo `firestore.rules`), não só a tela: sem ser administrador, o servidor recusa ler a lista de pessoas e mexer na lista de administradores. Não existe senha fixa no código; o acesso é pelo mesmo login do Google.

- Toda pessoa que entra grava o próprio perfil em `usuarios/{id}` (e-mail, nome, último acesso).
- Quem tem um documento em `admins/{id}` é administrador.
- Administradores veem a lista de pessoas, põem e tiram outros administradores. Ninguém tira a si mesmo, então o Aurion nunca fica sem administrador.
- Administradores **não** veem os lançamentos de ninguém.

Primeiro administrador (uma vez só, no console do Firebase):
1. Publique as regras novas: Firestore Database > Regras > cole o conteúdo de `firestore.rules` > Publicar.
2. Pegue o seu ID: no Aurion, aba Cadastros > Sua conta > Copiar ID (ou Authentication > Usuários, coluna "UID do usuário").
3. Firestore Database > Dados > Iniciar coleção. ID da coleção: `admins`. ID do documento: cole o seu ID. Campo: `email`, tipo string, valor: o seu e-mail. Salvar.
4. Recarregue o Aurion. A aba Administração aparece.

## Segurança (revisão de 21/12/2026)

- Os dados de cada pessoa ficam em `users/{id}` e só ela lê e grava. Coleções antigas do projeto não são apagadas, mas as regras deixam de liberar o acesso a elas.
- A chave `apiKey` do Firebase no código é pública por natureza; quem protege os dados são o login e as regras. Opcional: restringir a chave aos seus endereços no Google Cloud Console (APIs e serviços > Credenciais).
- Todo texto digitado passa por `esc()` antes de ir para a tela, para ninguém conseguir injetar código.
- O Firebase vem fixo na versão 10.14.1, direto do Google (gstatic), sem outros pacotes.
- O repositório é público: nada de dados pessoais nos cadastros iniciais.
- Qualquer conta Google consegue entrar e ganha um espaço próprio, vazio. Ninguém vê os dados de outra pessoa.

## Salvar na tela inicial

- **Android (Chrome):** abra o endereço, toque nos três pontinhos e em **Adicionar à tela inicial** ou **Instalar app**.
- **iPhone (Safari):** abra o endereço, toque no botão de compartilhar e em **Adicionar à Tela de Início**.

## Modo de teste

Abrindo o endereço com `?teste` no final, o app roda sem Firebase e guarda só naquele navegador. Serve para experimentar sem mexer nos dados de verdade.

## Arquivos

- `index.html`, `css/style.css`: a página e o visual (preto, branco e verde-limão).
- `js/app.js`: as telas e as regras do app.
- `js/calc.js`: datas (5º dia útil, feriados nacionais), mês financeiro, faturas e parcelas.
- `js/frase.js`: entende as frases de lançamento.
- `js/sementes.js`: os cadastros iniciais.
- `js/db.js`, `js/firebase-config.js`: login com Google e Firestore.
- `manifest.webmanifest`, `sw.js`, `icons/`: o que faz o site virar app na tela inicial.
- `firestore.rules`: regras de segurança do Firestore.
