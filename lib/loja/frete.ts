// Frete pela tabela (content/frete.ts). Função pura, usada nos dois lados: o
// carrinho mostra o valor; o servidor RECALCULA ao gravar o pedido a partir do
// CEP do endereço e ignora qualquer valor que o navegador mande.

import { frete as defaultTable, type FreteTable, type FreteZone } from "../../content/frete";
import type { DeliveryMethod, Shipping } from "./tipos";

/** A faixa da tabela para um CEP (com ou sem traço); null se o CEP não tem 8 números. */
export function shippingZone(cep: string, table: FreteTable = defaultTable): FreteZone | null {
  const digits = cep.replace(/\D/g, "");
  if (digits.length !== 8) return null;
  const n = Number(digits);
  return table.zones.find((zone) => zone.ceps.some(([from, to]) => n >= from && n <= to)) ?? table.fallback;
}

/**
 * O frete do pedido: na entrega, o da faixa do CEP; na retirada, nenhum.
 * null também quando a entrega ainda não tem CEP completo (o carrinho espera).
 */
export function shippingFor(
  delivery: DeliveryMethod | undefined,
  cep: string | undefined,
  table: FreteTable = defaultTable,
): Shipping | null {
  if (delivery !== "entrega" || !cep) return null;
  const zone = shippingZone(cep, table);
  return zone ? { zoneId: zone.id, label: zone.label, cents: zone.priceCents } : null;
}

/** Todas as faixas, na ordem da página "Entrega e frete" (o resto do Brasil por último). */
export const shippingZones = (table: FreteTable = defaultTable): readonly FreteZone[] => [...table.zones, table.fallback];
