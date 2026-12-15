// Mensagens do pedido para a loja (WhatsApp, ou e-mail quando a loja está sem
// WhatsApp). O texto é a "nota de pedido" que chega ao dono: precisa trazer o
// essencial mesmo se o link do site não abrir.

import { catalog } from "../../content/estatua";
import { buildWhatsAppUrl, contactUrl } from "../contato";
import { formatCents, formatInstallments } from "./estimativa";
import type { ItemConfig, Shipping } from "./tipos";
import { isVoucherGift, productDetails, productLabel } from "./produtos";

function describe(item: ItemConfig): string {
  const text = [productLabel(item), productDetails(item), item.petName ? `"${item.petName}"` : null].filter(Boolean).join(" · ");
  // a escultura Mini dos pedidos de antes de 07/12/2026, quando o voucher era um presente
  return isVoucherGift(item) ? `${text} (presente do voucher)` : text;
}

function lines(items: ItemConfig[]): string[] {
  return items.map((item, i) => `${i + 1}. 1x ${describe(item)}`);
}

/**
 * Plano B, quando o pagamento pelo site está desligado: o pedido já foi gravado
 * e a mensagem leva o código, o total (com o frete) e o link de acompanhamento.
 */
export function orderMessage(input: {
  code: string;
  items: ItemConfig[];
  estimateCents: number | null;
  trackUrl: string;
  /** Desconto da promoção da 2ª escultura. */
  discountCents?: number;
  voucherCode?: string;
  /** Desconto do voucher (já descontado em `estimateCents`). */
  voucherDiscountCents?: number;
  /** Frete da entrega (já somado em `estimateCents`). */
  shipping?: Shipping;
}): string {
  return [
    "Olá! Fiz um pedido personalizado do meu pet pelo site.",
    "",
    `Pedido: ${input.code}`,
    ...lines(input.items),
    "",
    ...(input.discountCents ? [`Desconto da 2ª escultura: − ${formatCents(input.discountCents)}`] : []),
    ...(input.voucherCode && input.voucherDiscountCents
      ? [`Voucher ${input.voucherCode} (${catalog.voucherDiscountPct}%): − ${formatCents(input.voucherDiscountCents)}`]
      : []),
    ...(input.shipping ? [`Frete (${input.shipping.label}): ${formatCents(input.shipping.cents)}`] : []),
    input.estimateCents === null
      ? `Valor: ${formatCents(null)} (a combinar aqui)`
      : `Total: ${formatCents(input.estimateCents)} à vista${formatInstallments(input.estimateCents) ? ` ou ${formatInstallments(input.estimateCents)}` : ""}`,
    `Acompanhar: ${input.trackUrl}`,
  ].join("\n");
}

/**
 * Plano B: o servidor não respondeu e o pedido NÃO foi gravado. O cliente
 * ainda consegue fechar com a loja (WhatsApp ou e-mail) e manda a foto por lá.
 */
export function fallbackMessage(items: ItemConfig[], voucherCode?: string): string {
  return [
    "Olá! Quero fazer um pedido personalizado do meu pet (o site não conseguiu registrar o pedido).",
    "",
    ...lines(items),
    ...(voucherCode ? ["", `Tenho o voucher ${voucherCode} (${catalog.voucherDiscountPct}% de desconto nas esculturas).`] : []),
    "",
    "Vou enviar a foto do meu pet por aqui.",
  ].join("\n");
}

/** O pedido pelo WhatsApp da loja; null se a loja está sem WhatsApp. */
export const whatsappUrl = (message: string) => buildWhatsAppUrl(message);
/** Dúvida sobre um pedido: WhatsApp da loja ou e-mail. */
export const orderSupportUrl = (code: string) =>
  contactUrl(`Olá! Tenho uma dúvida sobre o meu pedido ${code}.`, `Pedido ${code}`);
