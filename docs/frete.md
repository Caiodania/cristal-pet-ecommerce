# Frete

**Estado:** o frete é calculado e cobrado no site, por uma **tabela fixa por região**, escolhida pelo CEP de entrega. A loja funciona sem WhatsApp: o cliente vê o frete no carrinho, paga tudo junto no Mercado Pago e acompanha o pedido em "Meus pedidos". O WhatsApp fica só como canal de ajuda e como plano B quando o pagamento pelo site está desligado.

## A tabela

Fica em [`content/frete.ts`](../content/frete.ts). **Os valores ainda são provisórios** (TODO-CLIENTE: o Alexandre confirma):

| Faixa | CEPs | Valor |
|---|---|---|
| Indaiatuba (entrega na cidade) | 13330-000 a 13349-999 | R$ 10,00 |
| Estado de São Paulo | 01000-000 a 19999-999 | R$ 25,00 |
| Sul e Sudeste (RJ, ES, MG, PR, SC, RS) | 20000-000 a 39999-999 e 80000-000 a 99999-999 | R$ 35,00 |
| Demais estados | o resto | R$ 50,00 |
| Retirada com a loja | — | sem frete |

- **Um frete por pedido**, qualquer que seja a quantidade de esculturas.
- A primeira faixa que contém o CEP vale (por isso Indaiatuba vem antes do estado).
- Para mudar valores, faixas ou a cidade local: edite `content/frete.ts` e publique. O carrinho, a página [/entrega-e-frete](../app/(loja)/entrega-e-frete/page.tsx), o FAQ e o servidor usam a mesma tabela. Os testes conferem que a tabela é coerente (`lib/loja/frete.test.ts`).
- Pedidos já feitos guardam o frete do dia (faixa, nome e valor): mudar a tabela não muda pedidos antigos.

## Como funciona

1. **Carrinho:** ao digitar o CEP completo, aparece "Frete para Indaiatuba: R$ 10,00" e o total já com o frete. Na retirada, "Sem frete". O botão mostra o valor final ("Enviar pedido e pagar R$ 250,00").
2. **Servidor:** ao gravar o pedido, recalcula o frete pelo CEP do endereço (ignora qualquer valor que o navegador mande) e soma ao total (`estimate_cents`).
3. **Mercado Pago:** o frete vai como uma linha própria ("Frete (Indaiatuba)"). Com desconto da promoção, vai uma linha só com o total, citando o frete. O pagamento só confirma o pedido se o valor pago for o total com o frete.
4. **Painel e página do pedido:** mostram a linha do frete e o total.

**Voucher:** o voucher cobre a escultura de 10 cm, não o frete. Com entrega, o cliente paga só o frete pelo site; com retirada, não paga nada.

## Onde fica guardado

Sem coluna nova nem migration: o frete vai dentro do JSON do endereço (`orders.shipping_address`, criado na 0003), na chave `frete` (`{ zoneId, label, cents }`). O servidor separa os dois ao ler. O `npm run check:supabase` confere que o frete volta inteiro do Supabase.
