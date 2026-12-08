# Pagamento pelo site (Mercado Pago)

O cliente paga o pedido numa página do próprio Mercado Pago (Checkout Pro): **Pix, cartão de crédito em até 6x ou saldo da conta**. A loja nunca vê nem guarda dados de cartão. O frete da entrega (tabela por CEP, [`frete.md`](frete.md)) entra no mesmo pagamento, como uma linha própria.

## O fluxo

1. **Carrinho → "Enviar pedido e pagar".** O pedido é gravado (como antes) e o site pede ao servidor o link de pagamento (`POST /api/orders/:código/pay?t=…`). O cliente vai para o Mercado Pago.
2. **No Mercado Pago** o cliente paga (ou não). Depois ele volta para a página do pedido (`/pedido?c=…&t=…&pagamento=retorno`).
3. **Conferência.** A página do pedido pede ao servidor para conferir (`POST /api/orders/:código/payment/sync`); o servidor busca os pagamentos daquele pedido no Mercado Pago. Além disso, o Mercado Pago **avisa** o servidor sozinho (`POST /api/payments/mercadopago/webhook`), mesmo que o cliente feche a aba.
4. **Aprovado, com o valor certo → o pedido passa sozinho de "Novo" para "Confirmado"**, com o recado "Pagamento aprovado pelo Mercado Pago (Pix)" na linha do tempo do cliente. Com `MODEL_AUTO=confirmed`, o arquivo 3D também começa a ser gerado.
5. **Depois de pago**, a página do pedido diz que a escultura entra na produção e que o andamento aparece ali (na retirada: "avisamos quando estiver pronta"). Não há passo no WhatsApp.

Quando o pagamento pelo site **não** vale, o fluxo é o de antes (WhatsApp): pedido só com voucher e retirada (R$ 0: nada a pagar, o pedido já fica registrado) e pedido que o dono já confirmou à mão. Os quadros estão fora de venda por enquanto ([`quadros.md`](quadros.md)).

## O que o site mostra

| Situação no Mercado Pago | Cliente (página do pedido) | Dono (painel) |
|---|---|---|
| nenhum pagamento ainda | "Falta pagar R$ X" + **Pagar agora** | "Ainda sem pagamento pelo site" |
| Pix gerado, não pago (`pending`) | "Aguardando o pagamento" + **Já paguei: atualizar** + **Pagar de outra forma** | "Aguardando pagamento" |
| cartão em análise (`in_process`) | "O Mercado Pago está analisando" (sem botão de pagar: evita cobrança dupla) | "Pagamento em análise" |
| recusado / cancelado | aviso + **Tentar de novo** | "Pagamento recusado" |
| **aprovado** | "Pagamento aprovado: R$ X no Pix, em …" + "a escultura entra na produção" | **✓ Pago**, forma, parcelas, data e o nº do pagamento no Mercado Pago |
| devolvido / contestado | aviso | anotação interna na linha do tempo |

No painel, o botão **Conferir no Mercado Pago** busca de novo (útil se um aviso se perder).

## Segurança

- **O servidor nunca acredita no navegador nem no aviso.** O aviso só diz "olhe o pagamento nº X"; o servidor busca esse pagamento no Mercado Pago com o Access Token e confere: o pedido (`external_reference` = código do pedido), a moeda (BRL) e o **valor**. Valor diferente → não confirma e deixa uma anotação interna para o dono conferir.
- Um aviso forjado não paga nada: no máximo faz o servidor perguntar ao Mercado Pago sobre um pagamento que não é da loja (e ignorar).
- **Assinatura dos avisos (opcional):** com `MERCADOPAGO_WEBHOOK_SECRET`, o cabeçalho `x-signature` é conferido (HMAC-SHA256) e um aviso com assinatura errada é recusado (401). A segurança não depende dela (o servidor sempre busca o pagamento), mas ela barra lixo. O segredo fica em Suas integrações > a aplicação > **Webhooks** > Configurar notificações.
- **Pagamento em dobro:** se o cliente pagar duas vezes, o primeiro vale e o painel avisa (uma vez) para devolver um deles no Mercado Pago.
- **Pago depois de cancelado:** o pedido continua cancelado e o painel avisa para reabrir ou devolver.
- Aviso repetido (o Mercado Pago repete) e aviso que chega junto com a volta do cliente: a gravação é feita numa transação no banco (`apply_order_payment`, migration 0006) e só uma confirma.
- O Access Token só existe no servidor (variável de ambiente, nunca `NEXT_PUBLIC_`).

## Variáveis

| Variável | Para que serve |
|---|---|
| `MERCADOPAGO_ACCESS_TOKEN` | Access Token de **produção** (começa com `APP_USR-`). Com ele cadastrado, o pagamento pelo site liga sozinho |
| `MERCADOPAGO_TEST_ACCESS_TOKEN` | Access Token de **teste** (também começa com `APP_USR-`; o que muda é a aba Teste/Produção no painel do Mercado Pago) |
| `MERCADOPAGO_TEST` | `1` = usa o token de teste: ninguém é cobrado e o site mostra "Modo de teste" ao lado do botão de pagar |
| `MERCADOPAGO_WEBHOOK_SECRET` | opcional: assinatura secreta dos avisos (veja acima) |
| `MERCADOPAGO_MAX_INSTALLMENTS` | máximo de parcelas no cartão (padrão: o mesmo do site, 6) |
| `PAYMENT_PROVIDER` | normalmente vazio. `none` desliga o pagamento pelo site (volta ao WhatsApp); `mock` = pagamento simulado, só para desenvolvimento (recusado em produção) |

O servidor recusa subir com um token no formato errado (por exemplo, a Public Key no lugar do Access Token).

## Ligar em produção (Netlify + Supabase)

1. **Supabase > SQL Editor:** rode `supabase/migrations/0006_pagamentos.sql` (pode rodar de novo sem problema). Depois, `npm run check:supabase` confere (passo "grava o pagamento no pedido").
2. **Netlify > Site configuration > Environment variables:** cadastre `MERCADOPAGO_ACCESS_TOKEN` (produção). Para testar primeiro no site publicado, cadastre também `MERCADOPAGO_TEST_ACCESS_TOKEN` e `MERCADOPAGO_TEST=1`; depois de testar, apague o `MERCADOPAGO_TEST`.
3. Confira que `SITE_URL` (ou o `URL` da Netlify) é o endereço público com **https**: é para ele que o Mercado Pago devolve o cliente e manda os avisos.
4. Faça o deploy.
5. Confira em `https://<site>/api/config`: tem de aparecer `"payments":{"provider":"mercadopago","mode":"live"}`. Com `"mode":"test"`, o `MERCADOPAGO_TEST` ainda está cadastrado e ninguém é cobrado de verdade. Sem `payments`, o token de produção não está na Netlify.

**A conta do dono não paga:** o pedido feito com a conta de `ADMIN_EMAILS` entra confirmado, sem pagamento (veja [backend.md](backend.md#o-painel-do-dono)). Para o dono testar o pagamento, ele marca no carrinho "Cobrar pelo Mercado Pago (para testar o pagamento)".

**Antes de abrir para clientes, na conta do Mercado Pago do Alexandre:**
- **Parcelamento sem juros.** O site anuncia "6x sem juros". Quem decide se o comprador paga juros é a configuração da conta do vendedor no Mercado Pago (parcelamento sem acréscimo, com a taxa por conta da loja), não o código. Sem ela, o comprador vê juros nas parcelas e o site fica dizendo outra coisa.
- **Prazo de recebimento e taxas** de Pix e cartão: o dinheiro cai na conta do Mercado Pago conforme o plano escolhido lá.

## Testar

- **Sem Mercado Pago:** `PAYMENT_PROVIDER=mock` no servidor local. O botão de pagar abre uma página simulada com "Aprovar (Pix)", "Aprovar (cartão em 6x)", "Pix gerado, ainda não pago" e "Recusar".
- **Com o Mercado Pago de teste:** `MERCADOPAGO_TEST=1` (é o que o `.env.local` tem). Pague com os cartões de teste do Mercado Pago (Developers > Checkout Pro > "Testar integração"); no localhost o Mercado Pago não manda avisos e não volta sozinho: clique em "Voltar para o site" e a página do pedido confere.
- `npm test` cobre o fluxo inteiro (simulado e com a API do Mercado Pago imitada): aprovação, recusa, Pix pendente, análise, valor errado, pagamento em dobro, devolução, cancelado, aviso repetido, aviso forjado, assinatura e Mercado Pago fora do ar. `npm run test:sql` cobre a migration 0006.

## Limites conhecidos

- **Boleto está desligado** (leva até 3 dias úteis para compensar; o Pix é na hora). Para ligar, tire `ticket` de `excluded_payment_types` em `server/payments/mercadopago.ts`.
- **O frete entra no pagamento** como o item "Frete (faixa)" (com desconto, a linha única cita o frete). Pago sem o frete = valor diferente do pedido: não confirma e o dono recebe o aviso.
- **Desconto da 2ª escultura e voucher:** o Mercado Pago não aceita item com valor negativo, então esses pedidos aparecem lá como uma linha só ("Pedido CP-XXXXXX"), com o total certo; o detalhe fica na página do pedido.
- **Devolução** é feita pelo dono no próprio Mercado Pago; o site só registra (anotação interna).
