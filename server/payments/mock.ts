// Pagamento simulado (PAYMENT_PROVIDER=mock): para desenvolvimento e testes,
// sem Mercado Pago e sem dinheiro. O "checkout" é uma página da própria API
// (/api/payments/mock/checkout) com os botões "Aprovar", "Pix pendente" e
// "Recusar"; ela grava o pagamento aqui e volta para o pedido, como o Mercado
// Pago faz. A configuração recusa este provedor em produção.

import type { PaymentStatus } from "../../lib/loja/tipos";
import type { PaymentProvider, ProviderPayment } from "./types";

export type MockPaymentProvider = PaymentProvider & {
  /** Grava um pagamento do pedido, como se o cliente tivesse pago (ou tentado). */
  simulate(input: { orderCode: string; amountCents: number; status: PaymentStatus; method?: string }): ProviderPayment;
  /** Muda um pagamento existente (ex.: o Pix pendente foi pago; o dono devolveu). */
  setStatus(id: string, status: PaymentStatus): ProviderPayment;
};

export function createMockPaymentProvider(now: () => Date = () => new Date()): MockPaymentProvider {
  const payments = new Map<string, ProviderPayment>();
  let next = 9_000_000_001;

  return {
    name: "mock",
    mode: "mock",

    async createCheckout(input) {
      const total = input.items.reduce((sum, item) => sum + item.unitCents, 0);
      const query = new URLSearchParams({ ref: input.orderCode, valor: String(total), volta: input.returnUrl });
      return { url: `/api/payments/mock/checkout?${query}`, checkoutId: `mock-${input.orderCode}` };
    },

    async getPayment(id) {
      const payment = payments.get(id);
      return payment ? { ...payment } : null;
    },

    async findPayments(orderCode) {
      return [...payments.values()]
        .filter((p) => p.externalReference === orderCode)
        .sort((a, b) => Number(b.id) - Number(a.id))
        .map((p) => ({ ...p }));
    },

    verifyNotification() {
      return null;
    },

    simulate({ orderCode, amountCents, status, method = "pix" }) {
      const at = now().toISOString();
      const payment: ProviderPayment = {
        id: String(next++),
        status,
        externalReference: orderCode,
        amountCents,
        currency: "BRL",
        method,
        installments: method === "credit_card" ? 6 : 1,
        createdAt: at,
        approvedAt: status === "approved" ? at : undefined,
      };
      payments.set(payment.id, payment);
      return { ...payment };
    },

    setStatus(id, status) {
      const payment = payments.get(id);
      if (!payment) throw new Error(`pagamento simulado não existe: ${id}`);
      payment.status = status;
      if (status === "approved") payment.approvedAt ??= now().toISOString();
      return { ...payment };
    },
  };
}
