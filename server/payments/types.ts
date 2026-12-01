// Contrato do provedor de pagamento. Duas implementações: `mercadopago`
// (Checkout Pro, produção) e `mock` (simulado, desenvolvimento e testes).
//
// Regra de segurança que vale para qualquer provedor: o servidor NUNCA acredita
// no que chega pelo navegador ou pelo aviso (webhook). Ele sempre pergunta ao
// provedor, com a credencial secreta, qual é o pagamento e quanto foi pago.

import type { PaymentStatus } from "../../lib/loja/tipos";

/** Um pagamento como o provedor informa, já traduzido. */
export type ProviderPayment = {
  id: string;
  status: PaymentStatus;
  /** Motivo detalhado (cc_rejected_insufficient_amount…), só para o painel. */
  statusDetail?: string;
  /** O código do pedido (CP-XXXXXX) que mandamos ao criar o pagamento. */
  externalReference?: string;
  amountCents: number;
  currency: string;
  /** pix, credit_card, debit_card, account_money… */
  method?: string;
  installments?: number;
  createdAt?: string;
  approvedAt?: string;
};

export type CheckoutItem = {
  id: string;
  title: string;
  description?: string;
  unitCents: number;
};

export type CheckoutInput = {
  orderCode: string;
  items: CheckoutItem[];
  payer: { name?: string; email?: string; phone?: string };
  /** Página do pedido; o provedor volta para ela depois do pagamento. */
  returnUrl: string;
  /** Endereço público do aviso de pagamento (só com https: localhost não recebe). */
  notificationUrl?: string;
  /** Até quando o link de pagamento vale. */
  expiresAt: Date;
  maxInstallments: number;
};

export interface PaymentProvider {
  readonly name: "mercadopago" | "mock";
  readonly mode: "live" | "test" | "mock";
  /** Cria o link de pagamento (Checkout Pro) do pedido. */
  createCheckout(input: CheckoutInput): Promise<{ url: string; checkoutId: string }>;
  /** Um pagamento pelo número; null se não existe nesta conta. */
  getPayment(id: string): Promise<ProviderPayment | null>;
  /** Os pagamentos de um pedido (pelo código), do mais novo para o mais antigo. */
  findPayments(orderCode: string): Promise<ProviderPayment[]>;
  /**
   * Confere a assinatura do aviso. true = confere; false = assinatura errada;
   * null = não dá para conferir (sem segredo configurado ou aviso sem assinatura).
   */
  verifyNotification(input: { headers: Headers; dataId: string }): boolean | null;
}
