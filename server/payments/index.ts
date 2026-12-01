// Escolhe o provedor de pagamento pela configuração (PAYMENT_PROVIDER).
// "none" = sem pagamento pelo site: o pedido segue para o WhatsApp, como antes.

import type { ServerConfig } from "../env";
import { createMercadoPagoProvider } from "./mercadopago";
import { createMockPaymentProvider } from "./mock";
import type { PaymentProvider } from "./types";

export function resolvePayments(config: ServerConfig, now: () => Date): PaymentProvider | null {
  switch (config.paymentProvider) {
    case "mercadopago":
      return createMercadoPagoProvider(config);
    case "mock":
      return createMockPaymentProvider(now);
    default:
      return null;
  }
}
