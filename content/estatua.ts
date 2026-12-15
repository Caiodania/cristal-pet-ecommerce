// Catálogo da escultura 3D. Preço por tamanho, igual para qualquer tipo e cor, à
// vista ou em 6x sem juros. Alturas de 08/12/2026 e preços de 14/12/2026 (passados
// pelo dono): Pequena 10 cm R$ 149, Média 15 cm R$ 199 e Grande 20 cm R$ 240.
// Nada aqui é inventado: um `null` significa "a definir", a interface mostra
// "A definir" e o total do carrinho aparece como "A combinar".
//
// Este arquivo é importado pelo site e pelo servidor (cálculo da estimativa).
// Por isso só usa imports relativos e nenhuma API de navegador.

/**
 * Quantas prévias grátis cada conta tem. É o padrão do servidor (a variável
 * PREVIEWS_PER_ACCOUNT pode mudar o limite de verdade) e entra nos textos do
 * site, que são estáticos: ao mudar o número, mude aqui e publique de novo.
 */
export const previewsPerAccount = 3;

export type Size = {
  id: string;
  label: string;
  /** Uma frase sobre o uso da peça (cartão do tamanho). */
  blurb: string;
  /** Altura relativa na ilustração de escala (0 a 1; a maior vale 1). */
  scale: number;
  /** Altura da peça em centímetros (também vira a escala do arquivo 3D). */
  cm: number | null;
  /** Preço à vista, em centavos. */
  priceCents: number | null;
};

export type Pose = {
  id: string;
  label: string;
  /** Uma frase sobre o tipo (cartão do tipo). */
  description: string;
  /** Acréscimo de preço em centavos (null = a definir, conta como 0). */
  priceDeltaCents: number | null;
};

export type Color = {
  id: string;
  label: string;
  /** Uma frase sobre a cor (cartão da cor). */
  description: string;
  /** Cor do filamento, em hexadecimal (bolinha da cor e simulação na foto). */
  swatch: string;
  /**
   * Acabamento do filamento: "fosco" (PLA Matte, Velvet) ou "acetinado" (PLA
   * comum, com um leve brilho). Muda o brilho na simulação e o texto da IA.
   */
  finish: "fosco" | "acetinado";
  /** O carretel na oficina (tipo, linha e marca): sai na ficha de produção do painel. */
  filament: string;
  /** Selo opcional no cartão ("Mais vendida"…). Só use com dado real de venda. */
  badge?: string;
};

export type Catalog = {
  /** Muda sempre que preço ou opções mudam; o pedido guarda a versão usada. */
  version: string;
  sizes: Size[];
  /**
   * As alturas de antes, para os pedidos antigos continuarem na altura em que
   * foram vendidos (ficha de produção e arquivo 3D). Cada item do pedido grava a
   * versão do catálogo: se ela está em `versions`, a altura vem de `cm`.
   * Ao mudar uma altura, acrescente aqui a versão que está saindo.
   */
  previousHeights: { versions: string[]; cm: Record<string, number> }[];
  poses: Pose[];
  /** As cores à venda: só filamentos que o dono tem na oficina. */
  colors: Color[];
  /**
   * Cores que saíram da loja (o dono não tem o filamento). Ficam aqui só para
   * prévias, carrinhos e pedidos antigos continuarem com nome e ficha: nenhuma
   * prévia nem pedido novo sai nelas (lib/loja/produtos.ts, `retiredColor`).
   */
  retiredColors: Color[];
  /**
   * A escultura de 10 cm que o voucher dava de presente até 07/12/2026. Não é
   * vendida (fica fora de `sizes`) nem dada mais: só pedidos antigos têm itens
   * neste tamanho, e eles continuam mostrando "Mini 10 cm". A create_order
   * (0008_voucher_desconto.sql) recusa item novo com o id "mini".
   */
  legacyVoucherSize: { id: string; label: string; cm: number };
  /**
   * Desconto (%) do voucher do dono, nas esculturas do pedido (depois da
   * promoção da 2ª escultura; o frete não tem desconto).
   */
  voucherDiscountPct: number;
  /** Desconto (%) nas esculturas a partir da 2ª. null = sem promoção (some do site inteiro). */
  secondPieceDiscountPct: number | null;
  /** Em quantas parcelas sem juros dá para pagar (cada parcela = total ÷ parcelas). null = só à vista. */
  installments: number | null;
};

export const catalog: Catalog = {
  version: "precos-2026-12-14",

  sizes: [
    {
      id: "pequena",
      label: "Pequena",
      blurb: "Cabe em qualquer cantinho, da mesa de trabalho à prateleira.",
      scale: 0.5,
      cm: 10,
      priceCents: 14900,
    },
    {
      id: "media",
      label: "Média",
      blurb: "Na medida certa para estantes e aparadores.",
      scale: 0.75,
      cm: 15,
      priceCents: 19900,
    },
    {
      id: "grande",
      label: "Grande",
      blurb: "Uma peça de destaque no centro da sala.",
      scale: 1,
      cm: 20,
      priceCents: 24000,
    },
  ],

  // Até 08/12/2026 as alturas eram 15, 20 e 25 cm. Os preços não precisam de
  // histórico: cada item do pedido grava o valor cobrado.
  previousHeights: [
    {
      versions: ["precos-2026-11-20", "filamentos-2026-11-20", "filamentos-2026-12-02", "filamentos-2026-12-07", "filamentos-2026-12-08"],
      cm: { pequena: 15, media: 20, grande: 25 },
    },
  ],

  // O preço é só pelo tamanho: nenhum tipo cobra a mais (acréscimo 0).
  // TODO-CLIENTE: confirmar quais tipos a impressora do dono consegue fazer.
  poses: [
    {
      id: "na-pose",
      label: "Pose da foto",
      description: "A escultura repete a postura do seu pet na foto.",
      priceDeltaCents: 0,
    },
    {
      id: "sentado",
      label: "Sentado",
      description: "Sentadinho, de corpo inteiro: a pose mais clássica.",
      priceDeltaCents: 0,
    },
    {
      id: "busto",
      label: "Busto",
      description: "Só cabeça e peito, com todo o destaque para o rosto.",
      priceDeltaCents: 0,
    },
  ],

  // Os filamentos que o dono tem (fotos das caixas, 20/11, 02/12 e 07/12/2026).
  // Os fabricantes não publicam o hex: o swatch foi medido nas fotos, com a
  // etiqueta branca da caixa como referência de luz (Branco e Preto Velvet: o
  // filamento não aparece na janela da caixa, então o hex é o de referência de um
  // PLA aveludado). É ESTE hex que vale em todas as etapas: bolinha da cor,
  // simulação na foto (lib/loja/material.ts), texto da IA da prévia
  // (PROMPT_COLORS em server/providers/prompts.ts) e ficha de produção.
  // Filamento novo = uma cor aqui e uma linha lá.
  // Os ids "bege" e "marrom" são de antes da troca: prévias, carrinhos e pedidos
  // já gravados usam esses ids, por isso não mudam (o Marrom da Voolt3D é "cafe").
  colors: [
    { id: "branco", label: "Branco", finish: "fosco", filament: "PLA Premium Branco Velvet (Voolt3D)", description: "Branco aveludado e fosco, que realça cada detalhe do pelo.", swatch: "#eeede8" },
    { id: "bege", label: "Fóssil", finish: "fosco", filament: "PLA Premium Fóssil Velvet (Voolt3D)", description: "Bege-pedra aveludado e fosco, quente e acolhedor.", swatch: "#c9b590" },
    { id: "cafe", label: "Marrom", finish: "acetinado", filament: "PLA Premium Marrom (Voolt3D)", description: "Marrom café, profundo e aconchegante, com um leve brilho.", swatch: "#69503f" },
    { id: "cinza", label: "Cinza", finish: "fosco", filament: "PLA Matte Cinza (Multfila)", description: "Cinza fosco de tom médio, discreto e moderno.", swatch: "#a5a4a0" },
    { id: "preto", label: "Preto", finish: "fosco", filament: "PLA Premium Preto Velvet (Voolt3D)", description: "Preto aveludado e fosco, elegante e cheio de contraste.", swatch: "#2a2a2b" },
  ],

  // Fora de linha: o dono não tem o filamento. Prévias, carrinhos e pedidos antigos
  // nessas cores continuam com nome; prévia e pedido novos são recusados.
  // Histórico: branco e preto saíram em 02/12 e voltaram em 07/12/2026 (Velvet).
  retiredColors: [
    // Saiu em 08/12/2026: o dono não tem esse filamento.
    { id: "marrom", label: "Caramelo", finish: "fosco", filament: "PLA Matte Caramelo (Multfila)", description: "Caramelo dourado e fosco, um tom de mel.", swatch: "#bd9a5c" },
  ],

  // O antigo presente do voucher (até 07/12/2026): uma escultura de 10 cm. Não é
  // vendido nem dado mais; fica só para pedidos antigos mostrarem o tamanho.
  legacyVoucherSize: { id: "mini", label: "Mini 10 cm", cm: 10 },

  // Voucher do dono (áudio do Alexandre, 07/12/2026): 10% de desconto nas esculturas.
  voucherDiscountPct: 10,

  // "Leve 2 esculturas e ganhe 10% de desconto na segunda" (pedido do cliente, 20/11/2026):
  // vale para todas as esculturas compradas a partir da 2ª.
  secondPieceDiscountPct: 10,
  installments: 6,
};

/** Dicas de foto (valem para a impressão 3D: um pet só, corpo inteiro). */
export const photoTips = [
  "Um pet só em cada foto",
  "De preferência de corpo inteiro",
  "Boa iluminação, sem sombras fortes",
  "Fundo simples, sem outros objetos",
];

/** Os três passos da compra (página inicial). */
export const passos = [
  {
    number: "01",
    title: "Envie a foto",
    description:
      "Escolha o tamanho, o tipo e a cor, e envie uma boa foto do seu pet. Para gerar a prévia você cria uma conta grátis, em um minuto.",
  },
  {
    number: "02",
    title: "Veja a prévia",
    description:
      `Uma inteligência artificial cria a prévia da escultura a partir da foto, para você conferir antes de pedir. Cada conta tem ${previewsPerAccount} prévias grátis: não gostou? Gere outra.`,
  },
  {
    number: "03",
    title: "Peça e pague",
    description:
      "Pague pelo site, no Pix ou no cartão, com o frete calculado pelo CEP. A nossa equipe imprime a sua escultura e você acompanha cada etapa em Meus pedidos.",
  },
];
