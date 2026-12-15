# Vouchers e promoção da 2ª escultura

**Para ativar (07/12/2026): aplique a migration [`supabase/migrations/0008_voucher_desconto.sql`](../supabase/migrations/0008_voucher_desconto.sql) no SQL Editor do Supabase ANTES de publicar o código desta versão na Netlify.** Ela acrescenta a coluna `orders.voucher_discount_cents` e troca a função `create_order` (mesma assinatura). A `create_order` antiga exige a escultura Mini em todo pedido com voucher: sem a 0008, todo pedido com voucher seria recusado. Não apaga dados; pedidos antigos continuam como estão. Pode rodar de novo. Depois, rode `npm run check:supabase`: ele cria um voucher, faz um pedido com os 10% e confere que o desconto foi gravado.

As migrations anteriores continuam valendo, na ordem: [`0005_vouchers.sql`](../supabase/migrations/0005_vouchers.sql) (tabelas `vouchers` e `voucher_redemptions`) e [`0007_vouchers_entrega.sql`](../supabase/migrations/0007_vouchers_entrega.sql) (lote e entrega).

## Vouchers (presente do dono: 10% de desconto)

Cada voucher vale **10% de desconto nas esculturas do pedido**. O dono entrega o código junto com a lembrancinha de fim de ano (WhatsApp, cartão impresso ou um código fácil de lembrar) e cria e acompanha tudo em **Painel → Vouchers** (`/admin/vouchers`).

Até 07/12/2026 o voucher valia uma escultura de 10 cm (tamanho Mini) de graça. **Isso acabou**: só os 3 tamanhos vendidos (Pequena, Média e Grande) existem na loja. Os pedidos antigos com a Mini continuam aparecendo como eram ("Mini 10 cm", "Grátis com o voucher"); o tamanho fica em `legacyVoucherSize` só para isso.

**Como o cliente usa:** cria a escultura normalmente e adiciona ao carrinho. No carrinho, toca em **"Tenho um voucher"** e digita o código (ou chega pelo link do voucher, e o carrinho aplica sozinho). O desconto aparece na hora, numa linha própria: "Voucher CRISTAL-NATAL (10%) − R$ 29,90".

**A conta:**

- O desconto é sobre o valor das esculturas **depois** da promoção da 2ª escultura (os dois somam). Ex.: Grande (R$ 240) + Pequena (R$ 149): promoção − R$ 14,90 → R$ 374,10; voucher 10% → − R$ 37,41; total R$ 336,69.
- Uma escultura só: Média R$ 199 → − R$ 19,90 → R$ 179,10.
- **O frete não tem desconto.** Quadros (do parceiro) também não.
- O valor de cada escultura no pedido continua o preço cheio; o desconto do voucher fica gravado no pedido (`voucher_discount_cents`) e aparece no carrinho, na página do pedido, no painel e na mensagem do WhatsApp. No Mercado Pago, com qualquer desconto, o pedido vai numa linha só, com o total exato.

O número está em [`content/estatua.ts`](../content/estatua.ts) (`voucherDiscountPct: 10`). É o mesmo para todos os vouchers.

| Campo | O que é |
|---|---|
| Código | Em branco, o sistema gera `AUMOR-` + 8 caracteres (difícil de adivinhar). Pode ser um código próprio, de 4 a 24 letras, números ou hífen (ex.: `CRISTAL-NATAL`). Maiúsculas e minúsculas não importam. |
| Para quem ou por quê | Anotação só do dono (ex.: lembrancinha de Natal). |
| Quantas pessoas podem usar | De 1 a 1000. **Cada conta usa o mesmo voucher uma vez.** |
| Válido até | Opcional. Vale até as 23:59 (Brasília) do dia escolhido. |

**Um código só para todo mundo (ex.: "CRISTAL-NATAL"):** em **Criar voucher → "Um código só"**, digite o código, ponha em "Quantas pessoas podem usar" o número de lembrancinhas (até 1000) e, se quiser, a validade (ex.: 31/01/2027). É o jeito de escrever a mesma frase em todos os cartões. Cada conta usa uma vez. O lado ruim: quem tem o código pode passar adiante; para controlar quem usou, prefira os códigos de uso único do lote (abaixo).

**QR code:** o site ainda não gera QR code. O que já funciona: o link do voucher (`https://<site>/personalizar?voucher=CRISTAL-NATAL`) aplica o código sozinho; qualquer gerador de QR code transforma esse link num QR para imprimir no cartão.

Depois de criar, o painel mostra o código com **Copiar código** e **Mandar no WhatsApp** (abre o WhatsApp com a mensagem pronta, explicando os 10% de desconto, para o dono escolher o contato). Na lista: status (Ativo, Esgotado, Vencido, Desativado), usos, validade e os pedidos que usaram cada voucher, com link. O dono pode **desativar e reativar** e **editar** o número de usos (nunca abaixo do que já foi usado) e a validade. Voucher usado não é apagado: o histórico dos pedidos fica.

**Regras que o servidor garante** (o navegador não decide nenhuma):

- O voucher precisa estar ativo, dentro da validade e com usos sobrando; cada conta usa uma vez.
- Um voucher por pedido, e o pedido precisa ter pelo menos uma escultura (só quadro é recusado).
- O servidor recalcula o desconto; o valor do navegador não vale. Sem voucher, o banco grava o desconto de voucher como 0, qualquer que seja o valor recebido.
- A Mini não existe mais: ninguém cria prévia nesse tamanho, e o banco recusa um pedido novo com ela.
- O uso é gravado **na mesma transação** do pedido (`create_order`, com a linha do voucher travada): dois pedidos ao mesmo tempo não passam do número de usos, e um pedido recusado não deixa nada para trás.
- O carrinho confere o código antes (`POST /api/vouchers/check`, com poucas tentativas por rede e por conta: ninguém descobre códigos tentando) e o pedido confere de novo.

## Entregar os vouchers (o repertório do dono)

Feito para a lembrancinha de fim de ano: o dono gera os códigos de uma vez e vai entregando.

1. **Gerar.** Em **Painel → Vouchers → Criar voucher → "Vários códigos (um para cada cliente)"**: quantos (1 a 100 por vez), o motivo ou nome do lote (ex.: "Natal 2026"; em branco vira "Lote de 22/11/2026") e, se quiser, a validade. Cada código vale para **uma pessoa**. O lote é gravado de uma vez: ou saem todos, ou nenhum.
2. **Entregar**, do jeito que for melhor:
   - **WhatsApp:** o botão abre a mensagem pronta com o **link que já leva o código** (`/personalizar?voucher=AUMOR-…`). Quem abre o link vê a faixa "Voucher … guardado" em todas as páginas da loja, e o carrinho aplica o código sozinho (o cliente não digita nada). O código também vai escrito na mensagem.
   - **Cartão impresso:** "Imprimir cartões" monta uma folha A4 com 8 cartões para recortar (logo, "Vale-desconto", "10% de desconto na escultura 3D do seu pet", o código, o endereço da loja e o passo a passo). Bom para mandar junto com a lembrancinha.
   - **Lista:** "Copiar os códigos" (um por linha) e "Baixar planilha" (Excel: código, lote, para quem, validade, status e o link de cada um).
3. **Marcar para quem foi.** "Marcar como entregue" pede o nome (opcional) e tira o código de "Para entregar". Mandou pelo WhatsApp: o campo já abre sozinho. "Desfazer entrega" devolve o código (enquanto não foi usado).
4. **Acompanhar** pelas abas: **Para entregar** (o repertório: ativos, sem uso e sem dono), **Entregues** (esperando o cliente usar), **Usados**, **Vencidos ou desativados** e **Todos**. A busca acha por código, lote ou nome de quem recebeu, e copiar/imprimir/baixar valem para a aba e a busca da tela (ex.: busque "Natal 2026" e imprima o lote inteiro).

Só saem cartões de códigos que ainda valem. **Pedido cancelado não devolve o código**: se o desconto continuar valendo, gere outro.

## Promoção: leve 2, a partir da 2ª sai com 10%

Ligada em [`content/estatua.ts`](../content/estatua.ts) (`secondPieceDiscountPct: 10`). Com `null`, a promoção some do site inteiro.

- Com 2 ou mais esculturas no pedido, **cada uma a partir da 2ª** sai com 10% de desconto, sempre nas mais baratas (o desconto nunca cai na mais cara). Ex. (preços de 14/12/2026): Grande (R$ 240) + Pequena (R$ 149) = R$ 374,10; Grande + Média + Pequena = R$ 553,20 (10% na Média e na Pequena). Confirmado pelo cliente em 20/11/2026.
- Com voucher, os 10% do voucher vêm por cima, no valor que sobra (veja a conta acima).
- Vale só para esculturas (quadros não entram).
- O servidor recalcula tudo no pedido; o valor do navegador não vale.

**Onde a promoção aparece:** faixa no topo de todas as páginas da loja; selo no "Monte a sua" da vitrine; resumo do configurador; aviso depois de adicionar ao carrinho ("Crie mais uma e ganhe 10%"); no carrinho, com uma escultura, um convite para levar a 2ª e, com duas ou mais, "Promoção aplicada" com o valor economizado; a etiqueta "10% de desconto (2ª escultura)" no item; e uma pergunta no FAQ. Os textos estão em [`content/promocao.ts`](../content/promocao.ts).

## Testes

- `npm test`: a conta do voucher (sozinho, com a promoção, com quadro), o pedido guardando código e desconto, a página do pedido e o painel, o Mercado Pago cobrando o total com desconto (e não confirmando quem pagou o preço cheio), o frete sem desconto, prévia em Mini recusada, rotas do painel invisíveis para quem não é o dono, validade, desativar, uso único por conta, esgotar, limite de tentativas.
- `npm run test:sql`: as migrations 0005, 0007 e 0008 num Postgres real (PGlite), cada uma rodada duas vezes, com as recusas dentro da transação e os pedidos antigos intactos.
- `npm run test:e2e`: faixa da promoção, convite no carrinho, voucher inválido no carrinho, a página de vouchers do painel (criar, mensagem do WhatsApp, desativar) e o pedido pelo link do voucher com os 10% no carrinho, na mensagem e na página do pedido.
