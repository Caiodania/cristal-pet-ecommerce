// Frete das esculturas: tabela fixa por região, escolhida pelo CEP de entrega.
// O carrinho mostra o valor assim que o cliente digita o CEP, o servidor
// recalcula ao gravar o pedido (lib/loja/frete.ts) e o frete é pago junto, no
// Mercado Pago. Retirada não tem frete.
//
// TODO-CLIENTE: os valores abaixo são PROVISÓRIOS (estimativa de um envio de
// ~1 kg pelos Correios a partir de Indaiatuba). O Alexandre confirma os valores
// e, se quiser, a cidade da entrega local. Mudar aqui muda o site inteiro (o
// carrinho, a página "Entrega e frete" e o servidor); pedidos já feitos guardam
// o frete do dia em que foram feitos.

/**
 * Prazo de entrega, da confirmação do pagamento até a escultura chegar (produção
 * e transporte juntos). Passado pelo Alexandre em 15/12/2026. Aparece na página
 * "Entrega e frete", no FAQ e no carrinho.
 */
export const deliveryTime = "de 20 a 30 dias";

/** Retirada: sem endereço publicado, o local e o horário são combinados com o cliente. */
export const pickupNote = "Quando a escultura ficar pronta, a gente combina com você o local e o horário para buscar.";

export type FreteZone = {
  id: string;
  /** Como aparece no carrinho e no pedido: "Frete (Estado de São Paulo)". */
  label: string;
  /** Para a página "Entrega e frete": que lugares a faixa cobre. */
  areas: string;
  priceCents: number;
  /** Faixas de CEP (8 dígitos, inclusive). A primeira faixa que contém o CEP vale. */
  ceps: readonly (readonly [number, number])[];
};

export type FreteTable = {
  zones: readonly FreteZone[];
  /** O resto do Brasil (CEP fora de todas as faixas). */
  fallback: FreteZone;
};

export const frete: FreteTable = {
  zones: [
    {
      id: "local",
      label: "Indaiatuba",
      areas: "Entrega na cidade de Indaiatuba (SP)",
      priceCents: 1000,
      ceps: [[13330000, 13349999]],
    },
    {
      id: "sp",
      label: "Estado de São Paulo",
      areas: "Demais cidades do estado de São Paulo",
      priceCents: 2500,
      ceps: [[1000000, 19999999]],
    },
    {
      id: "sul-sudeste",
      label: "Sul e Sudeste",
      areas: "Rio de Janeiro, Espírito Santo, Minas Gerais, Paraná, Santa Catarina e Rio Grande do Sul",
      priceCents: 3500,
      // RJ e ES (20–29), MG (30–39), PR e SC (80–89), RS (90–99)
      ceps: [
        [20000000, 39999999],
        [80000000, 99999999],
      ],
    },
  ],
  fallback: {
    id: "brasil",
    label: "Demais estados",
    areas: "Centro-Oeste, Nordeste e Norte",
    priceCents: 5000,
    ceps: [],
  },
};
