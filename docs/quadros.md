# Quadros: pausados (como lançar depois)

**Desde 22/11/2026 a loja vende só as esculturas.** Os quadros estão prontos no código (configurador, prévia com IA, carrinho, pedido e painel), mas ficam escondidos e o servidor recusa tudo o que é de quadro. Nada foi apagado.

## O interruptor

`portraitsOnSale` em [`content/quadros.ts`](../content/quadros.ts). Com `false` (hoje):

| Onde | O que acontece |
|---|---|
| Menu, abas do celular, rodapé, vitrine | Sem quadros (a seção "Quadros" da vitrine não aparece) |
| `/quadros` e `/quadros/personalizar` | Mostram "Os quadros chegam em breve", com o caminho para a escultura, fora do Google (`noindex`) |
| Textos (conta, login, carrinho, pedidos, FAQ, título do site) | Falam só de esculturas |
| Carrinho | Um quadro guardado de antes aparece com o aviso "ainda não estão à venda" e precisa sair para enviar o pedido |
| Servidor | Recusa criar, gerar ou refazer prévia de quadro e recusa pedido com quadro (`409 product_unavailable`): nenhum gasto com IA |
| Painel do dono | Continua mostrando pedidos antigos com quadro, se houver |

O site e o servidor leem o mesmo valor (um teste confere). `QUADROS_ENABLED=1` liga os quadros só no servidor: serve para os testes, não para produção.

## Para lançar

1. **Preços** de tamanho e moldura em `content/quadros.ts` (hoje `null`: "a combinar"). Sem preço, o pedido de quadro não passa pelo Mercado Pago e é combinado no WhatsApp.
2. Confirmar com o parceiro tamanhos, molduras, prazo e frete.
3. Trocar `portraitsOnSale` para `true`, rodar `npm test` e `npm run test:e2e` (o E2E de hoje confere que **não** há quadros: ajuste essas verificações), revisar os textos e publicar.
4. Rever o FAQ (`content/faq.ts`) e a meta descrição do site (`app/layout.tsx`), que hoje falam só de esculturas.
5. A migration dos quadros (`0004_quadros.sql`) já está no banco: não precisa de nada no Supabase.
