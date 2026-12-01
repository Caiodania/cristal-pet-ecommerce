// Mercado Pago, Checkout Pro: o cliente paga numa página do próprio Mercado
// Pago (Pix, cartão em parcelas, saldo da conta) e volta para o pedido.
//
// Contrato REST (api.mercadopago.com; tokens conferidos com GET /users/me em 22/11/2026):
//   POST /checkout/preferences           → { id, init_point, sandbox_init_point }
//   GET  /v1/payments/ID                 → { id, status, status_detail, external_reference,
//                                            transaction_amount, currency_id, payment_method_id,
//                                            payment_type_id, installments, date_created, date_approved }
//   GET  /v1/payments/search?external_reference=CP-XXXXXX&sort=date_created&criteria=desc
//                                        → { results: [pagamento…], paging }
//
// O aviso (webhook) chega em notification_url com ?data.id=ID&type=payment (ou o
// formato antigo ?topic=payment&id=ID). Ele só diz "olhe o pagamento ID": o
// serviço busca o pagamento aqui, com o token, e só então mexe no pedido. Com
// MERCADOPAGO_WEBHOOK_SECRET, a assinatura do cabeçalho x-signature também é
// conferida (HMAC-SHA256 de "id:<data.id>;request-id:<x-request-id>;ts:<ts>;").

import { createHmac } from "node:crypto";
import type { PaymentStatus } from "../../lib/loja/tipos";
import { safeEqual } from "../crypto";
import type { ServerConfig } from "../env";
import type { CheckoutInput, PaymentProvider, ProviderPayment } from "./types";

const API = "https://api.mercadopago.com";
const TIMEOUT_MS = 15_000;
/** Até 13 caracteres aparecem na fatura do cartão. */
const STATEMENT = "AUMORDEPATAS";
const PAYMENT_ID = /^\d{1,20}$/;

type MpPayment = {
  id?: number | string;
  status?: string;
  status_detail?: string;
  external_reference?: string | null;
  transaction_amount?: number;
  currency_id?: string;
  payment_method_id?: string;
  payment_type_id?: string;
  installments?: number;
  date_created?: string;
  date_approved?: string | null;
};

/** Os status do Mercado Pago, resumidos nos que a loja usa. */
const STATUS: Record<string, PaymentStatus> = {
  pending: "pending",
  in_process: "in_process",
  authorized: "in_process",
  in_mediation: "in_process",
  approved: "approved",
  rejected: "rejected",
  cancelled: "cancelled",
  refunded: "refunded",
  charged_back: "charged_back",
};

export function toProviderPayment(p: MpPayment): ProviderPayment | null {
  const status = p.status ? STATUS[p.status] : undefined;
  if (p.id === undefined || !status || typeof p.transaction_amount !== "number") return null;
  return {
    id: String(p.id),
    status,
    statusDetail: p.status_detail || undefined,
    externalReference: p.external_reference || undefined,
    amountCents: Math.round(p.transaction_amount * 100),
    currency: p.currency_id ?? "",
    method: p.payment_method_id === "pix" ? "pix" : p.payment_type_id || undefined,
    installments: p.installments || undefined,
    createdAt: p.date_created || undefined,
    approvedAt: p.date_approved || undefined,
  };
}

/** Data no formato que o Mercado Pago aceita, no horário de Brasília (UTC−3, sem horário de verão). */
export function mpDate(date: Date): string {
  const local = new Date(date.getTime() - 3 * 60 * 60 * 1000);
  return local.toISOString().replace("Z", "-03:00");
}

/** DDD e número a partir do que o cliente digitou (com ou sem o 55). */
function phoneOf(phone: string | undefined) {
  let digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length > 11 && digits.startsWith("55")) digits = digits.slice(2);
  return digits.length >= 10 ? { area_code: digits.slice(0, 2), number: digits.slice(2) } : undefined;
}

export function preferenceBody(input: CheckoutInput, test: boolean) {
  const [first, ...rest] = (input.payer.name ?? "").trim().split(/\s+/);
  const https = input.returnUrl.startsWith("https://");
  return {
    items: input.items.map((item) => ({
      id: item.id,
      title: item.title.slice(0, 250),
      description: item.description?.slice(0, 250),
      quantity: 1,
      currency_id: "BRL",
      unit_price: item.unitCents / 100,
    })),
    payer: {
      name: first || undefined,
      surname: rest.join(" ") || undefined,
      // Com credenciais de teste, um e-mail de gente de verdade faz o Mercado Pago
      // recusar o pagamento ("uma das partes é de teste"): no teste ele não vai.
      email: test ? undefined : input.payer.email,
      phone: phoneOf(input.payer.phone),
    },
    back_urls: { success: input.returnUrl, pending: input.returnUrl, failure: input.returnUrl },
    // a volta automática só é aceita com endereço https (no localhost o cliente clica em "Voltar")
    auto_return: https ? "approved" : undefined,
    notification_url: input.notificationUrl,
    external_reference: input.orderCode,
    statement_descriptor: STATEMENT,
    payment_methods: {
      installments: input.maxInstallments,
      // boleto leva até 3 dias úteis para compensar; Pix é na hora
      excluded_payment_types: [{ id: "ticket" }],
    },
    expires: true,
    expiration_date_to: mpDate(input.expiresAt),
    metadata: { order_code: input.orderCode },
  };
}

/** A mensagem de erro do Mercado Pago, curta (vai só para o log). */
async function describeError(res: Response): Promise<string> {
  const text = await res.text().catch(() => "");
  try {
    const body = JSON.parse(text) as { message?: string; error?: string };
    return `${res.status} ${body.error ?? ""} ${body.message ?? ""}`.replace(/\s+/g, " ").trim().slice(0, 300);
  } catch {
    return `${res.status} ${text.replace(/\s+/g, " ").slice(0, 200)}`;
  }
}

export function createMercadoPagoProvider(config: ServerConfig, fetchFn: typeof fetch = fetch): PaymentProvider {
  const token = config.mercadoPagoAccessToken;
  if (!token) throw new Error("Mercado Pago sem Access Token (MERCADOPAGO_ACCESS_TOKEN).");
  const test = config.mercadoPagoTest;

  async function call(method: "GET" | "POST", path: string, body?: unknown): Promise<Response> {
    return fetchFn(`${API}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  }

  return {
    name: "mercadopago",
    mode: test ? "test" : "live",

    async createCheckout(input) {
      const res = await call("POST", "/checkout/preferences", preferenceBody(input, test));
      if (!res.ok) throw new Error(`mercadopago: criar preferência falhou (${await describeError(res)})`);
      const data = (await res.json()) as { id?: string; init_point?: string; sandbox_init_point?: string };
      const url = data.init_point ?? data.sandbox_init_point;
      if (!data.id || !url?.startsWith("https://")) throw new Error("mercadopago: preferência sem link de pagamento");
      return { url, checkoutId: data.id };
    },

    async getPayment(id) {
      if (!PAYMENT_ID.test(id)) return null;
      const res = await call("GET", `/v1/payments/${id}`);
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`mercadopago: buscar pagamento falhou (${await describeError(res)})`);
      return toProviderPayment((await res.json()) as MpPayment);
    },

    async findPayments(orderCode) {
      const query = new URLSearchParams({
        external_reference: orderCode,
        sort: "date_created",
        criteria: "desc",
        limit: "30",
      });
      const res = await call("GET", `/v1/payments/search?${query}`);
      if (!res.ok) throw new Error(`mercadopago: listar pagamentos falhou (${await describeError(res)})`);
      const data = (await res.json()) as { results?: MpPayment[] };
      return (data.results ?? [])
        .map(toProviderPayment)
        .filter((p): p is ProviderPayment => p !== null && p.externalReference === orderCode);
    },

    verifyNotification({ headers, dataId }) {
      const secret = config.mercadoPagoWebhookSecret;
      const header = headers.get("x-signature");
      if (!secret || !header) return null;
      const parts = new Map(
        header.split(",").map((part) => {
          const index = part.indexOf("=");
          return [part.slice(0, index).trim(), part.slice(index + 1).trim()] as const;
        }),
      );
      const ts = parts.get("ts");
      const v1 = parts.get("v1");
      if (!ts || !v1) return false;
      const requestId = headers.get("x-request-id");
      // só entra no texto assinado o que veio (o id em minúsculas, se tiver letras)
      const manifest =
        (dataId ? `id:${dataId.toLowerCase()};` : "") + (requestId ? `request-id:${requestId};` : "") + `ts:${ts};`;
      const expected = createHmac("sha256", secret).update(manifest).digest("hex");
      return safeEqual(expected, v1.toLowerCase());
    },
  };
}
