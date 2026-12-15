// Pagamento do pedido pelo site (Mercado Pago, Checkout Pro).
//
// Fluxo:
//   1. o cliente envia o pedido; o site pede o link de pagamento (startCheckout)
//      e leva o cliente ao Mercado Pago (Pix, cartão em parcelas, saldo da conta);
//   2. o Mercado Pago avisa o servidor (handleNotification) e devolve o cliente
//      à página do pedido, que pede uma conferência (syncOrderPayment);
//   3. pagamento aprovado com o valor certo → o pedido passa sozinho de "Novo"
//      para "Confirmado" e o dono vê no painel. O frete da entrega (tabela por
//      CEP, content/frete.ts) já está no total e vai como uma linha própria.
//
// Segurança: nada do que chega do navegador ou do aviso decide o pagamento. O
// servidor sempre busca o pagamento no Mercado Pago, com o Access Token, e
// confere o pedido (external_reference = código do pedido), a moeda e o valor.

import { contactVia } from "../../content/site";
import { productDetails, productLabel } from "../../lib/loja/produtos";
import { formatCents } from "../../lib/loja/estimativa";
import { paymentMethodLabel, type AdminOrderDto, type OrderDto } from "../../lib/loja/tipos";
import type { Ctx } from "../context";
import { HttpError, readJson } from "../http";
import type { CheckoutItem, ProviderPayment } from "../payments/types";
import type { MockPaymentProvider } from "../payments/mock";
import type { OrderRecord } from "../store/types";
import { canPay } from "./payment-dto";
import { adminOrderDto, autoStartModels, customerOrderDto, loadCustomerOrder } from "./orders";

const CHECKOUT_TTL_MS = 3 * 24 * 60 * 60 * 1000;

const unavailable = () =>
  new HttpError(
    502,
    "payment_unavailable",
    `Não conseguimos falar com o Mercado Pago agora. Tente de novo em instantes ou fale com a gente ${contactVia}.`,
  );

/** Os itens que aparecem no Mercado Pago (a soma é sempre o total do pedido). */
export function checkoutItems(order: OrderRecord): CheckoutItem[] {
  const total = order.estimateCents ?? 0;
  const paid = order.items.filter((item) => (item.unitCents ?? 0) > 0);
  const sum = paid.reduce((s, item) => s + (item.unitCents ?? 0), 0);
  const shipping = order.shipping && order.shipping.cents > 0 ? order.shipping : undefined;
  const freight: CheckoutItem[] = shipping
    ? [{ id: "frete", title: `Frete (${shipping.label})`, description: "Entrega no endereço do pedido", unitCents: shipping.cents }]
    : [];
  if (!order.discountCents && !order.voucherDiscountCents && sum + (shipping?.cents ?? 0) === total) {
    return [
      ...paid.map((item) => ({
        id: item.id,
        title: `${productLabel(item)} ${item.petName ? `de ${item.petName}` : "do seu pet"}`,
        description: productDetails(item),
        unitCents: item.unitCents ?? 0,
      })),
      ...freight,
    ];
  }
  // Com desconto, uma linha só com o total: o Mercado Pago não aceita item
  // negativo e o detalhe fica na página do pedido.
  const names = order.items.map((item) => item.petName).filter(Boolean);
  const extras = [
    order.discountCents ? `com ${formatCents(order.discountCents)} de desconto` : "",
    order.voucherDiscountCents
      ? `${order.discountCents ? "" : "com "}${formatCents(order.voucherDiscountCents)} de desconto do voucher`
      : "",
    shipping ? `frete de ${formatCents(shipping.cents)} incluso` : "",
  ].filter(Boolean);
  return [
    {
      id: order.code,
      title: `Pedido ${order.code} · AUmor de Patas`,
      description: `${order.items.length} ${order.items.length === 1 ? "item" : "itens"}${names.length ? ` (${names.join(", ")})` : ""}${extras.length ? `, ${extras.join(", ")}` : ""}`,
      unitCents: total,
    },
  ];
}

const isPublicHttps = (url: string) => {
  try {
    const { protocol, hostname } = new URL(url);
    return protocol === "https:" && hostname !== "localhost" && !hostname.endsWith(".localhost");
  } catch {
    return false;
  }
};

/** O link de pagamento do pedido. Confere antes se ele já não foi pago (aviso perdido). */
export async function startCheckout(ctx: Ctx, code: string, token: string): Promise<{ url: string }> {
  const payments = ctx.payments;
  if (!payments) {
    throw new HttpError(409, "payments_disabled", `O pagamento pelo site não está ligado. Fale com a gente ${contactVia}.`);
  }
  let order = await loadCustomerOrder(ctx, code, token);
  // evita cobrar duas vezes: o cliente pode ter pago e o aviso ainda não ter chegado
  try {
    order = await syncOrderPayment(ctx, order);
  } catch (error) {
    console.error(`[pagamento] conferir antes de abrir o pagamento falhou (${order.code}):`, error);
    throw unavailable();
  }
  if (order.paymentStatus === "approved") throw new HttpError(409, "already_paid", "Este pedido já está pago.");
  if (order.paymentStatus === "in_process") {
    throw new HttpError(
      409,
      "payment_in_process",
      "O pagamento deste pedido está em análise no Mercado Pago. Aguarde a resposta antes de pagar de novo.",
    );
  }
  if (!canPay(ctx, order)) {
    throw new HttpError(409, "cannot_pay", `Este pedido não pode ser pago pelo site. Fale com a gente ${contactVia}.`);
  }

  const account = order.userId ? await ctx.store.getProfile(order.userId) : null;
  const site = ctx.config.siteUrl;
  const returnUrl = `${site}/pedido?${new URLSearchParams({ c: order.code, t: token, pagamento: "retorno" })}`;
  try {
    const { url } = await payments.createCheckout({
      orderCode: order.code,
      items: checkoutItems(order),
      payer: { name: order.customerName, email: account?.email, phone: order.customerPhone },
      returnUrl,
      // o Mercado Pago só avisa endereços públicos com https (no localhost a volta do cliente confere)
      notificationUrl:
        payments.name === "mercadopago" && isPublicHttps(site) ? `${site}/api/payments/mercadopago/webhook` : undefined,
      expiresAt: new Date(ctx.now().getTime() + CHECKOUT_TTL_MS),
      maxInstallments: ctx.config.paymentMaxInstallments,
    });
    return { url };
  } catch (error) {
    console.error(`[pagamento] criar o link de pagamento falhou (${order.code}):`, error);
    throw unavailable();
  }
}

/**
 * Qual pagamento do pedido vale (a lista vem do mais novo para o mais antigo):
 * o pagamento guardado, se ele foi aprovado (para ver se foi devolvido depois);
 * senão um aprovado; senão a tentativa mais nova (Pix pendente, cartão recusado…).
 */
function pickPayment(order: OrderRecord, list: ProviderPayment[]): ProviderPayment | undefined {
  return (
    (order.paymentStatus === "approved" ? list.find((p) => p.id === order.paymentId) : undefined) ??
    list.find((p) => p.status === "approved") ??
    list[0]
  );
}

/** Pergunta ao provedor os pagamentos do pedido e grava o que valer. */
export async function syncOrderPayment(ctx: Ctx, order: OrderRecord): Promise<OrderRecord> {
  if (!ctx.payments) return order;
  const list = await ctx.payments.findPayments(order.code);
  let current = order;
  // um segundo pagamento aprovado também passa por applyPayment (vira aviso para o dono)
  const second = list.find((p) => p.status === "approved" && p.id !== order.paymentId && order.paymentStatus === "approved");
  const payment = pickPayment(order, list);
  if (payment) current = await applyPayment(ctx, current, payment);
  if (second && second.id !== payment?.id) current = await applyPayment(ctx, current, second);
  return current;
}

const brl = (cents: number) => formatCents(cents);

/**
 * Grava um pagamento (já buscado no provedor) no pedido. Idempotente: o mesmo
 * aviso pode chegar várias vezes, e o aviso e a volta do cliente podem chegar juntos.
 */
export async function applyPayment(ctx: Ctx, order: OrderRecord, payment: ProviderPayment): Promise<OrderRecord> {
  if (payment.externalReference !== order.code) return order;
  const unchanged =
    order.paymentId === payment.id &&
    order.paymentStatus === payment.status &&
    order.paidCents === payment.amountCents;
  if (unchanged) return order;

  const method = paymentMethodLabel(payment.method);
  const ref = `nº ${payment.id}`;

  // Um pagamento aprovado não é trocado por outra tentativa (recusada, mais antiga…).
  if (order.paymentStatus === "approved" && order.paymentId !== payment.id) {
    if (payment.status !== "approved" || order.events.some((e) => e.note?.includes(ref))) return order;
    return ctx.store.addOrderEvent(order.id, {
      status: order.status,
      note: `[interno] Atenção: outro pagamento aprovado no Mercado Pago (${ref}, ${brl(payment.amountCents)}). O pedido já estava pago (nº ${order.paymentId}): devolva um dos dois no Mercado Pago.`,
    });
  }

  const record = {
    paymentProvider: ctx.payments?.name ?? "mercadopago",
    paymentId: payment.id,
    paymentStatus: payment.status,
    paymentStatusDetail: payment.statusDetail,
    paymentMethod: payment.method,
    paymentInstallments: payment.installments,
    paidCents: payment.amountCents,
    paidAt: payment.status === "approved" ? (payment.approvedAt ?? ctx.now().toISOString()) : undefined,
  };
  const statusChanged = order.paymentStatus !== payment.status || order.paymentId !== payment.id;
  const amountOk = payment.currency === "BRL" && payment.amountCents === order.estimateCents;

  let confirmNote: string | undefined;
  let event: { status: typeof order.status; note: string } | undefined;
  if (payment.status === "approved" && statusChanged) {
    if (!amountOk) {
      event = {
        status: order.status,
        note: `[interno] Pagamento ${ref} aprovado com valor diferente do pedido: recebido ${brl(payment.amountCents)}${payment.currency !== "BRL" ? ` (${payment.currency})` : ""}, pedido ${formatCents(order.estimateCents)}. Confira antes de confirmar.`,
      };
    } else if (order.status === "new") {
      // o recado que o cliente vê na linha do tempo
      confirmNote = `Pagamento aprovado pelo Mercado Pago${method ? ` (${method})` : ""}.`;
    } else {
      event = {
        status: order.status,
        note:
          order.status === "canceled"
            ? `[interno] Pagamento ${ref} aprovado (${brl(payment.amountCents)}) num pedido cancelado: reabra o pedido ou devolva o valor no Mercado Pago.`
            : `[interno] Pagamento ${ref} aprovado no Mercado Pago (${brl(payment.amountCents)}${method ? `, ${method}` : ""}).`,
      };
    }
  } else if (statusChanged && (payment.status === "refunded" || payment.status === "charged_back")) {
    event = {
      status: order.status,
      note:
        payment.status === "refunded"
          ? `[interno] Pagamento ${ref} devolvido no Mercado Pago.`
          : `[interno] Pagamento ${ref} contestado pelo comprador no cartão (chargeback). Veja no Mercado Pago.`,
    };
  }

  const { order: updated, confirmed } = await ctx.store.updateOrderPayment(order.id, record, { confirmNote, event });
  if (confirmed && ctx.config.modelAuto === "confirmed") await autoStartModels(ctx, updated);
  return updated;
}

// ───────── Rotas ─────────

/** A página do pedido confere o pagamento (na volta do Mercado Pago). Sem resposta do provedor, mostra o que já sabe. */
export async function syncForCustomer(ctx: Ctx, code: string, token: string): Promise<OrderDto> {
  let order = await loadCustomerOrder(ctx, code, token);
  try {
    order = await syncOrderPayment(ctx, order);
  } catch (error) {
    console.error(`[pagamento] conferir o pagamento falhou (${order.code}):`, error);
  }
  return customerOrderDto(ctx, order);
}

export async function syncForAdmin(ctx: Ctx, id: string): Promise<AdminOrderDto> {
  const order = await ctx.store.getOrderById(id);
  if (!order) throw new HttpError(404, "not_found", "Pedido não encontrado.");
  if (!ctx.payments) throw new HttpError(409, "payments_disabled", "O pagamento pelo site não está ligado.");
  try {
    return adminOrderDto(ctx, await syncOrderPayment(ctx, order));
  } catch (error) {
    console.error(`[pagamento] conferir o pagamento (painel) falhou (${order.code}):`, error);
    throw unavailable();
  }
}

const PAYMENT_ID = /^[\w-]{1,40}$/;

/**
 * O aviso do Mercado Pago. Responde 200 depressa para tudo o que não é com a
 * loja (outros tipos, pagamento de outro sistema): senão ele repete por dias.
 * Erro ao falar com o Mercado Pago → 500, e ele tenta de novo mais tarde.
 */
export async function handleNotification(ctx: Ctx, req: Request, url: URL): Promise<{ ok: true; ignored?: string }> {
  const payments = ctx.payments;
  if (!payments || payments.name !== "mercadopago") return { ok: true, ignored: "payments_disabled" };

  let body: Record<string, unknown> = {};
  try {
    const parsed = await readJson(req, 16 * 1024);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) body = parsed as Record<string, unknown>;
  } catch {
    /* corpo vazio ou fora do formato: o que vale está na URL */
  }
  const data = body.data && typeof body.data === "object" ? (body.data as Record<string, unknown>) : {};
  const type = url.searchParams.get("type") ?? url.searchParams.get("topic") ?? body.type ?? body.topic;
  const queryId = url.searchParams.get("data.id");
  const id = String(queryId ?? data.id ?? url.searchParams.get("id") ?? "");
  if (type !== "payment" || !PAYMENT_ID.test(id)) return { ok: true, ignored: "not_a_payment" };

  if (payments.verifyNotification({ headers: req.headers, dataId: queryId ?? id }) === false) {
    throw new HttpError(401, "invalid_signature", "Assinatura do aviso inválida.");
  }

  const payment = await payments.getPayment(id);
  if (!payment?.externalReference) return { ok: true, ignored: "unknown_payment" };
  const order = await ctx.store.getOrderByCode(payment.externalReference);
  if (!order) return { ok: true, ignored: "unknown_order" };
  await applyPayment(ctx, order, payment);
  return { ok: true };
}

// ───────── Checkout simulado (PAYMENT_PROVIDER=mock) ─────────

const esc = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function mockParams(ctx: Ctx, params: URLSearchParams) {
  if (ctx.payments?.name !== "mock") throw new HttpError(404, "not_found", "Rota não encontrada.");
  const ref = params.get("ref") ?? "";
  const cents = Number(params.get("valor"));
  const back = params.get("volta") ?? "";
  // só volta para o próprio site (não vira um redirecionador aberto)
  let backOk = false;
  try {
    backOk = new URL(back).origin === new URL(ctx.config.siteUrl).origin;
  } catch {
    backOk = false;
  }
  if (!/^CP-[A-Z0-9]{6}$/.test(ref) || !Number.isInteger(cents) || cents <= 0 || !backOk) {
    throw new HttpError(400, "invalid_input", "Link de pagamento simulado inválido.");
  }
  return { ref, cents, back, mock: ctx.payments as MockPaymentProvider };
}

export function mockCheckoutPage(ctx: Ctx, url: URL): Response {
  const { ref, cents, back } = mockParams(ctx, url.searchParams);
  const hidden = (name: string, value: string) => `<input type="hidden" name="${name}" value="${esc(value)}">`;
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Pagamento simulado</title>
<style>body{font-family:system-ui,sans-serif;max-width:32rem;margin:3rem auto;padding:0 1rem;color:#0b2347}button{display:block;width:100%;margin:.75rem 0;padding:1rem;border-radius:.75rem;border:2px solid #0b2347;font-size:1.05rem;font-weight:700;background:#fff;color:#0b2347;cursor:pointer}button.ok{background:#0b2347;color:#fff}p.tag{background:#fff3c4;padding:.5rem .75rem;border-radius:.5rem}</style></head>
<body><p class="tag">Modo de teste: ninguém paga de verdade.</p><h1>Pagamento simulado</h1>
<p>Pedido <strong>${esc(ref)}</strong> · <strong>${esc(formatCents(cents))}</strong></p>
<form method="post" action="/api/payments/mock/checkout">${hidden("ref", ref)}${hidden("valor", String(cents))}${hidden("volta", back)}
<button class="ok" name="acao" value="aprovar">Aprovar (Pix)</button>
<button name="acao" value="cartao">Aprovar (cartão em 6x)</button>
<button name="acao" value="pendente">Pix gerado, ainda não pago</button>
<button name="acao" value="recusar">Recusar</button></form></body></html>`;
  return new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}

export async function mockCheckoutAction(ctx: Ctx, req: Request): Promise<Response> {
  const form = new URLSearchParams(await req.text());
  const { ref, cents, back, mock } = mockParams(ctx, form);
  const action = form.get("acao");
  const payment = mock.simulate({
    orderCode: ref,
    amountCents: cents,
    status: action === "recusar" ? "rejected" : action === "pendente" ? "pending" : "approved",
    method: action === "cartao" ? "credit_card" : "pix",
  });
  const target = new URL(back);
  target.searchParams.set("status", payment.status);
  target.searchParams.set("payment_id", payment.id);
  return new Response(null, { status: 303, headers: { Location: target.toString(), "Cache-Control": "no-store" } });
}
