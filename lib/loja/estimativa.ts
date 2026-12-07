// Cálculo da estimativa do pedido. Função pura, usada nos dois lados: o site
// mostra o valor; o servidor RECALCULA ao gravar o pedido e ignora o que o
// navegador mandou. O frete da entrega é somado à parte (lib/loja/frete.ts).

import { catalog as defaultCatalog, type Catalog } from "../../content/estatua";
import { portraitCatalog, type PortraitCatalog } from "../../content/quadros";
import { colorOf } from "./produtos";
import type { ItemConfig } from "./tipos";

export type PriceResult =
  | { ok: true; unitCents: number | null }
  | { ok: false; error: string };

/**
 * Preço de UMA escultura: tamanho + acréscimo do tipo.
 * Devolve `unitCents: null` quando o tamanho ainda não tem preço (a definir).
 * Um acréscimo `null` (a definir) conta como 0.
 */
export function priceItem(config: ItemConfig, catalog: Catalog = defaultCatalog, portraits: PortraitCatalog = portraitCatalog): PriceResult {
  if (config.productType === "quadro") {
    const size = portraits.sizes.find((s) => s.id === config.sizeId);
    const style = portraits.styles.find((s) => s.id === config.styleId);
    const frame = portraits.frames.find((f) => f.id === config.frameId);
    if (!size) return { ok: false, error: `Tamanho de quadro inválido: ${config.sizeId}` };
    if (!style) return { ok: false, error: `Estilo inválido: ${config.styleId}` };
    if (!frame) return { ok: false, error: `Moldura inválida: ${config.frameId}` };
    if (size.priceCents === null || style.priceDeltaCents === null || frame.priceDeltaCents === null) return { ok: true, unitCents: null };
    return { ok: true, unitCents: size.priceCents + style.priceDeltaCents + frame.priceDeltaCents };
  }
  const size = catalog.sizes.find((s) => s.id === config.sizeId);
  const pose = catalog.poses.find((p) => p.id === config.poseId);
  // uma cor que saiu da loja ainda tem preço (carrinho antigo mostra o valor);
  // quem barra prévia e pedido nela é o servidor (validate.ts e assertOnSale)
  const color = colorOf(config.colorId, catalog);
  if (!size) return { ok: false, error: `Tamanho inválido: ${config.sizeId}` };
  if (!pose) return { ok: false, error: `Tipo inválido: ${config.poseId}` };
  if (!color) return { ok: false, error: `Cor inválida: ${config.colorId}` };
  if (size.priceCents === null) return { ok: true, unitCents: null };
  return { ok: true, unitCents: size.priceCents + (pose.priceDeltaCents ?? 0) };
}

export type Estimate = {
  /** Preço unitário de cada item, na ordem recebida (null = a definir). */
  unitCents: (number | null)[];
  /** Desconto da promoção da 2ª escultura (0 se não houver). */
  discountCents: number;
  /** Desconto do voucher (0 sem voucher). */
  voucherDiscountCents: number;
  /** Posições das esculturas com o desconto da promoção. */
  discountedIndexes: number[];
  /** Total; null se algum item ainda não tem preço. */
  totalCents: number | null;
};

export type EstimateOptions = {
  /** O pedido tem um voucher válido (o servidor confere): `voucherDiscountPct` nas esculturas. */
  voucher?: boolean;
};

/**
 * Estimativa do carrinho:
 *  1. a promoção (`secondPieceDiscountPct`) dá o desconto em cada escultura
 *     a partir da 2ª, começando pelas mais baratas (nunca na mais cara);
 *  2. o voucher (`voucherDiscountPct`) dá o desconto no valor das esculturas
 *     que sobra depois da promoção.
 * Quadros (do parceiro) não entram em nenhum dos dois. O frete fica de fora: é
 * somado à parte (lib/loja/frete.ts), sem desconto.
 */
export function estimate(
  items: ItemConfig[],
  catalog: Catalog = defaultCatalog,
  portraits: PortraitCatalog = portraitCatalog,
  options: EstimateOptions = {},
): Estimate {
  const unitCents: (number | null)[] = [];
  for (const item of items) {
    const result = priceItem(item, catalog, portraits);
    if (!result.ok) throw new Error(result.error);
    unitCents.push(result.unitCents);
  }

  // esculturas com preço, da mais cara para a mais barata (empate: a que veio antes)
  const sculptures = items
    .map((item, index) => ({ index, cents: unitCents[index] }))
    .filter((s): s is { index: number; cents: number } => items[s.index].productType !== "quadro" && s.cents !== null)
    .sort((a, b) => b.cents - a.cents || a.index - b.index);

  const pct = catalog.secondPieceDiscountPct;
  const discounted = pct && sculptures.length > 1 ? sculptures.slice(1) : [];
  const discountCents = pct ? Math.round(discounted.reduce((sum, s) => sum + s.cents, 0) * (pct / 100)) : 0;

  const sculpturesCents = sculptures.reduce((sum, s) => sum + s.cents, 0);
  const voucherDiscountCents = options.voucher
    ? Math.round((sculpturesCents - discountCents) * (catalog.voucherDiscountPct / 100))
    : 0;

  const base = {
    unitCents,
    discountCents,
    voucherDiscountCents,
    discountedIndexes: discounted.map((s) => s.index),
  };
  if (unitCents.some((u) => u === null)) return { ...base, totalCents: null };
  const subtotal = (unitCents as number[]).reduce((sum, p) => sum + p, 0);
  return { ...base, totalCents: subtotal - discountCents - voucherDiscountCents };
}

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/** "R$ 1.234,50" ou "A combinar" quando ainda não há preço. */
export function formatCents(cents: number | null): string {
  return cents === null ? "A combinar" : brl.format(cents / 100);
}

/**
 * "6x de R$ 33,17 sem juros" (o total dividido pelas parcelas, arredondado ao
 * centavo, como o cliente informa). null quando não há preço ou parcelamento.
 */
export function formatInstallments(cents: number | null, count: number | null = defaultCatalog.installments): string | null {
  if (cents === null || cents <= 0 || !count || count < 2) return null;
  return `${count}x de ${brl.format(Math.round(cents / count) / 100)} sem juros`;
}
