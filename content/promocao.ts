// A promoção da 2ª escultura em palavras, num lugar só: a faixa do topo, a vitrine,
// o configurador, o carrinho e o FAQ usam estes textos. A regra (e o número) vem de
// content/estatua.ts (secondPieceDiscountPct); sem ela, a promoção some do site.

import { catalog } from "./estatua";

const pct = catalog.secondPieceDiscountPct;

export const promo = pct
  ? {
      pct,
      /** Faixa do topo e chamadas de destaque. */
      headline: `Leve 2 esculturas e ganhe ${pct}% de desconto na segunda`,
      /** Selos e lembretes curtos. */
      short: `2ª escultura com ${pct}% de desconto`,
      /** A regra inteira (carrinho e FAQ). */
      rule: `Na compra de 2 ou mais esculturas, a partir da 2ª cada uma sai com ${pct}% de desconto, sempre nas mais baratas. Vale para as esculturas compradas: a escultura de 10 cm do voucher, que é presente, não entra na conta.`,
    }
  : null;
