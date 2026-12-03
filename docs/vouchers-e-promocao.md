# Vouchers e promoção da 2ª escultura

**Para ativar:** aplique a migration [`supabase/migrations/0005_vouchers.sql`](../supabase/migrations/0005_vouchers.sql) no SQL Editor do Supabase, depois da `0004_quadros.sql`, e só então publique o código desta versão na Netlify. Ela cria as tabelas `vouchers` e `voucher_redemptions`, acrescenta duas colunas em `orders` e troca a função `create_order` (mesma assinatura). Não apaga pedidos nem prévias.

**Vouchers em lote (22/11/2026):** aplique também a [`0007_vouchers_entrega.sql`](../supabase/migrations/0007_vouchers_entrega.sql), depois da `0006_pagamentos.sql`. Ela só acrescenta colunas em `vouchers` (para quem foi entregue, e duas colunas calculadas pelo banco para as abas e a busca). Pode rodar de novo. O `npm run check:supabase` gera um lote, marca um código como entregue e confere as abas.

**Pode rodar de novo.** Se você já tinha rodado a primeira versão deste arquivo (a do "N esculturas grátis", de 20/11/2026), rode esta outra vez: ela tira as colunas que deixaram de existir (`vouchers.free_items` e `orders.voucher_cents`) e troca a `create_order`. Depois, rode `npm run check:supabase`: ele cria um voucher, faz um pedido com a escultura de 10 cm e apaga tudo no fim.

## Vouchers (presente do dono)

Cada voucher vale **uma escultura de 10 cm (tamanho Mini), de graça**. Esse tamanho **não é vendido**: não aparece na loja, só sai pelo voucher. O dono cria e acompanha em **Painel → Vouchers** (`/admin/vouchers`).

**Como o cliente usa:** cria a escultura normalmente, em qualquer tamanho, e adiciona ao carrinho. No carrinho, toca em **"Tenho um voucher"** e digita o código. Se tiver mais de uma escultura, escolhe **qual delas sai em 10 cm** (com uma só, é ela). O tipo, a cor e o nome continuam os da prévia; só o tamanho vira Mini, e o preço, grátis. As outras esculturas seguem no tamanho e no preço escolhidos. Quer a mesma escultura grande e também a de 10 cm? Cria outra prévia do mesmo pet (cada prévia vale um item do pedido).

| Campo | O que é |
|---|---|
| Código | Em branco, o sistema gera `AUMOR-` + 8 caracteres (difícil de adivinhar). Pode ser um código próprio, de 4 a 24 letras, números ou hífen. Maiúsculas e minúsculas não importam. |
| Para quem ou por quê | Anotação só do dono (ex.: sorteio do Instagram). |
| Quantas pessoas podem usar | De 1 a 1000. **Cada conta usa o mesmo voucher uma vez.** |
| Válido até | Opcional. Vale até as 23:59 (Brasília) do dia escolhido. |

Depois de criar, o painel mostra o código com **Copiar código** e **Mandar no WhatsApp** (abre o WhatsApp com a mensagem pronta, explicando a escultura de 10 cm, para o dono escolher o contato). Na lista: status (Ativo, Esgotado, Vencido, Desativado), usos, validade e os pedidos que usaram cada voucher, com link. O dono pode **desativar e reativar** e **editar** o número de usos (nunca abaixo do que já foi usado) e a validade. Voucher usado não é apagado: o histórico dos pedidos fica.

No pedido, a escultura do voucher aparece como **"Mini 10 cm"**, com "Grátis (voucher)", e o painel mostra a altura de 10 cm para a impressão (o arquivo 3D sai nessa escala). A mensagem do WhatsApp que o cliente envia também marca a escultura como "presente do voucher".

**Regras que o servidor garante** (o navegador não decide nenhuma):

- O voucher precisa estar ativo, dentro da validade e com usos sobrando; cada conta usa uma vez.
- Um voucher, **uma escultura** de presente, escolhida entre as esculturas do carrinho (quadro não vale). Sem escolher, o pedido é recusado com o aviso para escolher.
- O tamanho Mini só existe com voucher: ninguém cria uma prévia nesse tamanho, e o banco recusa um pedido com Mini sem voucher (ou com duas). A Mini é gravada sempre a R$ 0.
- O uso é gravado **na mesma transação** do pedido (`create_order`, com a linha do voucher travada): dois pedidos ao mesmo tempo não passam do número de usos, e um pedido recusado não deixa nada para trás.
- O carrinho confere o código antes (`POST /api/vouchers/check`, com poucas tentativas por rede e por conta: ninguém descobre códigos tentando) e o pedido confere de novo.
- O frete não entra no voucher: na entrega, o cliente paga só o frete pelo site (tabela por CEP, [`frete.md`](frete.md)); na retirada, não paga nada.

O tamanho do presente está em [`content/estatua.ts`](../content/estatua.ts) (`voucherSize`: id `mini`, 10 cm). O id `mini` também está na `create_order` da migration: se mudar um, mude o outro.

## Entregar os vouchers (o repertório do dono)

Feito para o presente de fim de ano: o dono gera os códigos de uma vez e vai entregando.

1. **Gerar.** Em **Painel → Vouchers → Criar voucher → "Vários códigos (um para cada cliente)"**: quantos (1 a 100 por vez), o motivo ou nome do lote (ex.: "Natal 2026"; em branco vira "Lote de 22/11/2026") e, se quiser, a validade. Cada código vale para **uma pessoa**. O lote é gravado de uma vez: ou saem todos, ou nenhum.
2. **Entregar**, do jeito que for melhor:
   - **WhatsApp:** o botão abre a mensagem pronta com o **link que já leva o código** (`/personalizar?voucher=AUMOR-…`). Quem abre o link vê a faixa "Voucher … guardado" em todas as páginas da loja, e o carrinho aplica o código sozinho (o cliente não digita nada). O código também vai escrito na mensagem.
   - **Cartão impresso:** "Imprimir cartões" monta uma folha A4 com 8 cartões para recortar (logo, "Vale-presente", o código, o endereço da loja e o passo a passo). Bom para mandar junto com uma entrega ou dar na loja.
   - **Lista:** "Copiar os códigos" (um por linha) e "Baixar planilha" (Excel: código, lote, para quem, validade, status e o link de cada um).
3. **Marcar para quem foi.** "Marcar como entregue" pede o nome (opcional) e tira o código de "Para entregar". Mandou pelo WhatsApp: o campo já abre sozinho. "Desfazer entrega" devolve o código (enquanto não foi usado).
4. **Acompanhar** pelas abas: **Para entregar** (o repertório: ativos, sem uso e sem dono), **Entregues** (esperando o cliente usar), **Usados**, **Vencidos ou desativados** e **Todos**. A busca acha por código, lote ou nome de quem recebeu, e copiar/imprimir/baixar valem para a aba e a busca da tela (ex.: busque "Natal 2026" e imprima o lote inteiro).

Só saem cartões de códigos que ainda valem. **Pedido cancelado não devolve o código**: se o presente continuar valendo, gere outro.

"Um código só" continua para o caso de um código com nome próprio que vale para várias pessoas (ex.: sorteio).

**O pedido de presente:** a escultura do voucher sai a R$ 0. **O frete não entra no voucher**: com entrega, o cliente paga só o frete pelo site, no Mercado Pago; com retirada, o pedido fica em R$ 0, sem pagamento, e a tela final diz que não há nada a pagar (sem passar pelo WhatsApp). Para um presente 100% sem custo com entrega, baixe o valor da faixa em `content/frete.ts` ou combine a retirada.

## Promoção: leve 2, a partir da 2ª sai com 10%

Ligada em [`content/estatua.ts`](../content/estatua.ts) (`secondPieceDiscountPct: 10`). Com `null`, a promoção some do site inteiro.

- Com 2 ou mais esculturas **compradas** no pedido, **cada uma a partir da 2ª** sai com 10% de desconto, sempre nas mais baratas (o desconto nunca cai na mais cara). Ex.: Grande (R$ 299) + Pequena (R$ 199) = R$ 478,10; Grande + Média + Pequena = R$ 683,10 (10% na Média e na Pequena). Confirmado pelo cliente em 20/11/2026.
- A escultura de 10 cm do voucher não é comprada: não conta para a promoção. Ex.: Grande, Média e Pequena com voucher, e a Média escolhida para sair em 10 cm → compradas: Grande e Pequena → 10% na Pequena (total R$ 478,10).
- Vale só para esculturas (quadros não entram).
- O servidor recalcula tudo no pedido; o valor do navegador não vale.

**Onde a promoção aparece:** faixa no topo de todas as páginas da loja; selo no "Monte a sua" da vitrine; resumo do configurador; aviso depois de adicionar ao carrinho ("Crie mais uma e ganhe 10%"); no carrinho, com uma escultura, um convite para levar a 2ª e, com duas ou mais, "Promoção aplicada" com o valor economizado; a etiqueta "10% de desconto (2ª escultura)" no item; e uma pergunta no FAQ. Os textos estão em [`content/promocao.ts`](../content/promocao.ts).

## Testes

- `npm test`: regras do preço (voucher, promoção e os dois juntos), a escultura escolhida saindo em Mini a R$ 0, recusa sem escolha ou com quadro, prévia em Mini recusada, rotas do painel invisíveis para quem não é o dono, validade, desativar, uso único por conta, esgotar, limite de tentativas.
- `npm run test:sql`: a migration 0005 num Postgres real (PGlite), rodada duas vezes (inclusive por cima da primeira versão), com as recusas dentro da transação.
- `npm run test:e2e`: faixa da promoção, convite no carrinho, voucher inválido no carrinho e a página de vouchers do painel (criar, mensagem do WhatsApp, desativar).
