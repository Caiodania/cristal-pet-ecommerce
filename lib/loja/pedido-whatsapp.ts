// Mensagens de WhatsApp do pedido. O texto é a "nota de pedido" que chega ao
// dono: precisa trazer o essencial mesmo se o link do site não abrir.

import { site } from "../../content/site";
import { buildWhatsAppUrl } from "../whatsapp";
import { formatCents, formatInstallments } from "./estimativa";
import { paymentMethodLabel, type ItemConfig } from "./tipos";
import { isVoucherGift, productDetails, productLabel } from "./produtos";

function describe(item: ItemConfig): string {
  const text = [productLabel(item), productDetails(item), item.petName ? `"${item.petName}"` : null].filter(Boolean).join(" · ");
  return isVoucherGift(item) ? `${text} (presente do voucher)` : text;
}

function lines(items: ItemConfig[]): string[] {
  return items.map((item, i) => `${i + 1}. 1x ${describe(item)}`);
}

/** Pedido já gravado no site: leva o código e o link de acompanhamento. */
export function orderMessage(input: {
  code: string;
  items: ItemConfig[];
  estimateCents: number | null;
  trackUrl: string;
  /** Desconto da promoção da 2ª escultura. */
  discountCents?: number;
  voucherCode?: string;
  /** Já pago pelo site (Mercado Pago): a conversa é só para combinar a entrega. */
  paid?: { cents: number; method?: string };
}): string {
  const method = paymentMethodLabel(input.paid?.method);
  // só a escultura do voucher: nada a pagar, a conversa é para combinar a entrega
  const gift = input.estimateCents === 0 && !!input.voucherCode;
  return [
    input.paid
      ? "Olá! Fiz e paguei um pedido personalizado do meu pet pelo site. Quero combinar a entrega."
      : gift
        ? "Olá! Fiz pelo site o pedido da escultura de presente (voucher). Quero combinar a entrega."
        : "Olá! Fiz um pedido personalizado do meu pet pelo site.",
    "",
    `Pedido: ${input.code}`,
    ...lines(input.items),
    "",
    ...(input.voucherCode ? [`Voucher ${input.voucherCode}: escultura de 10 cm de presente`] : []),
    ...(input.discountCents ? [`Desconto da 2ª escultura: − ${formatCents(input.discountCents)}`] : []),
    input.paid
      ? `Pago no site: ${formatCents(input.paid.cents)} (Mercado Pago${method ? `, ${method}` : ""})`
      : gift
        ? "Total: grátis (voucher)"
        : input.estimateCents === null
        ? `Valor: ${formatCents(null)} (a combinar aqui)`
        : `Total: ${formatCents(input.estimateCents)} à vista${formatInstallments(input.estimateCents) ? ` ou ${formatInstallments(input.estimateCents)}` : ""}`,
    `Acompanhar: ${input.trackUrl}`,
  ].join("\n");
}

/**
 * Plano B: o servidor não respondeu e o pedido NÃO foi gravado. O cliente
 * ainda consegue fechar pelo WhatsApp e manda a foto por lá.
 */
export function fallbackMessage(items: ItemConfig[], voucherCode?: string): string {
  return [
    "Olá! Quero fazer um pedido personalizado do meu pet (o site não conseguiu registrar o pedido).",
    "",
    ...lines(items),
    ...(voucherCode ? ["", `Tenho o voucher ${voucherCode} (escultura de 10 cm de presente).`] : []),
    "",
    "Vou enviar a foto do meu pet por aqui.",
  ].join("\n");
}

export const whatsappUrl = (message: string) => buildWhatsAppUrl(message);
export const supportUrl = () => buildWhatsAppUrl(site.whatsapp.messages.duvida);
export const orderSupportUrl = (code: string) =>
  buildWhatsAppUrl(`Olá! Tenho uma dúvida sobre o meu pedido ${code}.`);
