import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { describe, it } from "node:test";
import { frete } from "../../content/frete";
import type { Ctx } from "../context";
import { loadConfig } from "../env";
import { createMercadoPagoProvider, mpDate, preferenceBody, toProviderPayment } from "../payments/mercadopago";
import type { MockPaymentProvider } from "../payments/mock";
import { checkoutItems } from "../services/payments";
import { CUSTOMER, PICKUP, adminCookie, call, makeCtx, readyPreview, type TestEnv } from "./helpers";

const FAKE_TOKEN = "APP_USR-1111111111111111-112210-0123456789abcdef0123456789abcdef-123456789";
const FAKE_TEST_TOKEN = "APP_USR-2222222222222222-112210-0123456789abcdef0123456789abcdef-987654321";

let nets = 0;
const netOf = () => `198.51.${100 + (++nets >> 8)}.${nets & 255}`;

/** Um pedido de uma escultura Média (R$ 199,00), pronto para pagar. Com retirada (sem frete), a não ser que o teste mande outro cliente. */
async function newOrder(ctx: Ctx, as = "ana@exemplo.com", customer: object = PICKUP) {
  const ip = netOf();
  const preview = await readyPreview(ctx, { as, ip });
  const res = await call(ctx, "POST", "/api/orders", {
    as,
    ip,
    json: { previewIds: [preview], customer, consent: true },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return { code: res.body.order.code as string, token: res.body.token as string, order: res.body.order };
}

const pay = (ctx: Ctx, code: string, token: string) => call(ctx, "POST", `/api/orders/${code}/pay?t=${token}`, { json: {} });
const sync = (ctx: Ctx, code: string, token: string) =>
  call(ctx, "POST", `/api/orders/${code}/payment/sync?t=${token}`, { json: {} });
const mockOf = (ctx: Ctx) => ctx.payments as MockPaymentProvider;

function mockCtx(env: TestEnv = {}) {
  return makeCtx({ PAYMENT_PROVIDER: "mock", ...env });
}

describe("pagamento: configuração", () => {
  const base = { NODE_ENV: "test", STORE: "memory", ADMIN_SESSION_SECRET: "x".repeat(40) };

  it("sem token fica desligado; com o token de produção liga o Mercado Pago sozinho", () => {
    assert.equal(loadConfig(base).paymentProvider, "none");
    const live = loadConfig({ ...base, MERCADOPAGO_ACCESS_TOKEN: FAKE_TOKEN, MERCADOPAGO_TEST_ACCESS_TOKEN: FAKE_TEST_TOKEN });
    assert.equal(live.paymentProvider, "mercadopago");
    assert.equal(live.mercadoPagoAccessToken, FAKE_TOKEN);
    assert.equal(live.mercadoPagoTest, false);
    assert.equal(live.paymentMaxInstallments, 6);
  });

  it("MERCADOPAGO_TEST=1 usa o token de teste; PAYMENT_PROVIDER=none desliga mesmo com token", () => {
    const test = loadConfig({ ...base, MERCADOPAGO_ACCESS_TOKEN: FAKE_TOKEN, MERCADOPAGO_TEST_ACCESS_TOKEN: FAKE_TEST_TOKEN, MERCADOPAGO_TEST: "1" });
    assert.equal(test.mercadoPagoAccessToken, FAKE_TEST_TOKEN);
    assert.equal(test.mercadoPagoTest, true);
    const off = loadConfig({ ...base, MERCADOPAGO_ACCESS_TOKEN: FAKE_TOKEN, PAYMENT_PROVIDER: "none" });
    assert.equal(off.paymentProvider, "none");
    assert.equal(off.mercadoPagoAccessToken, undefined);
  });

  it("recusa token no formato errado (Public Key), teste sem token de teste e pagamento simulado em produção", () => {
    assert.throws(
      () => loadConfig({ ...base, MERCADOPAGO_ACCESS_TOKEN: "8f0a0d6e-1234-4c3b-9d1e-5a6b7c8d9e0f" }),
      /APP_USR-/,
    );
    assert.throws(() => loadConfig({ ...base, PAYMENT_PROVIDER: "mercadopago", MERCADOPAGO_TEST: "1" }), /TEST_ACCESS_TOKEN/);
    assert.throws(
      () => loadConfig({ ...base, NODE_ENV: "production", STORE: "supabase", SUPABASE_URL: "https://x.supabase.co", SUPABASE_ANON_KEY: "a", PAYMENT_PROVIDER: "mock" }),
      /simulado/,
    );
    assert.throws(() => loadConfig({ ...base, PAYMENT_PROVIDER: "paypal" }), /não existe/);
  });

  it("/api/config conta ao site se o pagamento está ligado (e se é teste)", async () => {
    const off = makeCtx();
    assert.equal((await call(off.ctx, "GET", "/api/config")).body.payments, undefined);
    const { ctx } = mockCtx();
    assert.deepEqual((await call(ctx, "GET", "/api/config")).body.payments, { provider: "mock", mode: "mock" });
    const test = makeCtx({ MERCADOPAGO_TEST_ACCESS_TOKEN: FAKE_TEST_TOKEN, MERCADOPAGO_TEST: "1" });
    assert.deepEqual((await call(test.ctx, "GET", "/api/config")).body.payments, { provider: "mercadopago", mode: "test" });
  });
});

describe("pagamento: fluxo do pedido (simulado)", () => {
  it("pedido → link de pagamento → aprovado → a volta confere e o pedido fica Confirmado", async () => {
    const { ctx } = mockCtx();
    const { code, token, order } = await newOrder(ctx);
    assert.equal(order.canPay, true);
    assert.equal(order.payment, undefined);
    assert.equal(order.status, "new");

    const link = await pay(ctx, code, token);
    assert.equal(link.status, 200, JSON.stringify(link.body));
    assert.match(link.body.url, /^\/api\/payments\/mock\/checkout\?/);

    // a "página do Mercado Pago" simulada mostra o pedido e o valor
    const page = await call(ctx, "GET", link.body.url);
    assert.equal(page.status, 200);
    assert.match(String(page.body), new RegExp(code));
    assert.match(String(page.body), /199,00/);

    // o cliente aprova: volta para o pedido, como o Mercado Pago faz
    const params = new URL(link.body.url, "http://localhost:8888").searchParams;
    const form = new URLSearchParams({ ref: params.get("ref")!, valor: params.get("valor")!, volta: params.get("volta")!, acao: "aprovar" });
    const back = await call(ctx, "POST", "/api/payments/mock/checkout", {
      body: form.toString(),
      headers: { "content-type": "application/x-www-form-urlencoded" },
    });
    assert.equal(back.status, 303);
    const location = new URL(back.headers.get("location")!);
    assert.equal(location.pathname, "/pedido");
    assert.equal(location.searchParams.get("c"), code);
    assert.equal(location.searchParams.get("t"), token);
    assert.equal(location.searchParams.get("pagamento"), "retorno");

    // sem aviso (simulado não avisa): o pedido só muda quando a página confere
    assert.equal((await call(ctx, "GET", `/api/orders/${code}?t=${token}`)).body.status, "new");
    const synced = await sync(ctx, code, token);
    assert.equal(synced.status, 200);
    assert.equal(synced.body.status, "confirmed");
    assert.equal(synced.body.payment.status, "approved");
    assert.equal(synced.body.payment.paidCents, 19900);
    assert.equal(synced.body.payment.method, "pix");
    assert.equal(synced.body.canPay, false);
    const last = synced.body.timeline.at(-1);
    assert.deepEqual([last.status, last.note], ["confirmed", "Pagamento aprovado pelo Mercado Pago (Pix)."]);

    // conferir de novo não repete nada; pagar de novo é recusado
    const again = await sync(ctx, code, token);
    assert.equal(again.body.timeline.length, synced.body.timeline.length);
    const twice = await pay(ctx, code, token);
    assert.equal(twice.status, 409);
    assert.equal(twice.body.error.code, "already_paid");

    // o dono vê na lista e no detalhe (com o número do pagamento)
    const cookie = await adminCookie(ctx);
    const [row] = (await call(ctx, "GET", `/api/admin/orders?q=${code}`, { cookie })).body.orders;
    assert.equal(row.paymentStatus, "approved");
    const detail = (await call(ctx, "GET", `/api/admin/orders/${row.id}`, { cookie })).body;
    assert.match(detail.paymentId, /^\d+$/);
    assert.equal(detail.payment.status, "approved");
    // "meus pedidos" também mostra
    const mine = await call(ctx, "GET", "/api/me/orders", { as: "ana@exemplo.com" });
    assert.equal(mine.body.orders[0].paymentStatus, "approved");
  });

  it("recusado: o pedido continua Novo e dá para tentar de novo; o Pix pago depois confirma", async () => {
    const { ctx } = mockCtx();
    const { code, token } = await newOrder(ctx);
    mockOf(ctx).simulate({ orderCode: code, amountCents: 19900, status: "rejected", method: "credit_card" });
    const rejected = await sync(ctx, code, token);
    assert.equal(rejected.body.status, "new");
    assert.equal(rejected.body.payment.status, "rejected");
    assert.equal(rejected.body.canPay, true);
    assert.equal((await pay(ctx, code, token)).status, 200);

    // gerou um Pix e ainda não pagou: pendente (ainda pode pagar de outra forma)
    const pix = mockOf(ctx).simulate({ orderCode: code, amountCents: 19900, status: "pending" });
    const pending = await sync(ctx, code, token);
    assert.equal(pending.body.payment.status, "pending");
    assert.equal(pending.body.canPay, true);

    // pagou o Pix: o aprovado vale, mesmo havendo a tentativa recusada
    mockOf(ctx).setStatus(pix.id, "approved");
    const paid = await sync(ctx, code, token);
    assert.equal(paid.body.status, "confirmed");
    assert.equal(paid.body.payment.status, "approved");
  });

  it("cartão em análise: não deixa pagar de novo (evita cobrança dupla)", async () => {
    const { ctx } = mockCtx();
    const { code, token } = await newOrder(ctx);
    mockOf(ctx).simulate({ orderCode: code, amountCents: 19900, status: "in_process", method: "credit_card" });
    const res = await pay(ctx, code, token);
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, "payment_in_process");
  });

  it("valor pago diferente do pedido: não confirma e deixa anotação interna para o dono", async () => {
    const { ctx } = mockCtx();
    const { code, token } = await newOrder(ctx);
    mockOf(ctx).simulate({ orderCode: code, amountCents: 100, status: "approved" });
    const res = await sync(ctx, code, token);
    assert.equal(res.body.status, "new");
    assert.equal(res.body.payment.status, "approved");
    // o cliente não vê a anotação interna
    assert.ok(!res.body.timeline.some((e: { note?: string }) => e.note?.includes("valor diferente")));
    const cookie = await adminCookie(ctx);
    const [row] = (await call(ctx, "GET", `/api/admin/orders?q=${code}`, { cookie })).body.orders;
    const detail = (await call(ctx, "GET", `/api/admin/orders/${row.id}`, { cookie })).body;
    assert.ok(detail.timeline.some((e: { note?: string }) => /^\[interno\] Pagamento nº \d+ aprovado com valor diferente/.test(e.note ?? "")));
  });

  it("dois pagamentos aprovados: o primeiro vale e o dono recebe um aviso (uma vez só) para devolver um", async () => {
    const { ctx } = mockCtx();
    const { code, token } = await newOrder(ctx);
    mockOf(ctx).simulate({ orderCode: code, amountCents: 19900, status: "approved" });
    const first = await sync(ctx, code, token);
    const firstId = (await ctx.store.getOrderByCode(code))!.paymentId;
    mockOf(ctx).simulate({ orderCode: code, amountCents: 19900, status: "approved", method: "credit_card" });
    await sync(ctx, code, token);
    await sync(ctx, code, token);
    const stored = (await ctx.store.getOrderByCode(code))!;
    assert.equal(first.body.status, "confirmed");
    assert.equal(stored.paymentId, firstId);
    assert.equal(stored.events.filter((e) => e.note?.includes("devolva um dos dois")).length, 1);

    // o dono devolveu o primeiro: fica anotado, e o pedido segue pago pelo segundo
    mockOf(ctx).setStatus(firstId!, "refunded");
    const after = await sync(ctx, code, token);
    const final = (await ctx.store.getOrderByCode(code))!;
    assert.ok(final.events.some((e) => e.note === `[interno] Pagamento nº ${firstId} devolvido no Mercado Pago.`));
    assert.equal(after.body.payment.status, "approved");
    assert.notEqual(final.paymentId, firstId);
    assert.equal(after.body.status, "confirmed");

    // um pagamento único devolvido aparece como devolvido
    const other = await newOrder(ctx, "bia@exemplo.com");
    const only = mockOf(ctx).simulate({ orderCode: other.code, amountCents: 19900, status: "approved" });
    await sync(ctx, other.code, other.token);
    mockOf(ctx).setStatus(only.id, "refunded");
    assert.equal((await sync(ctx, other.code, other.token)).body.payment.status, "refunded");
  });

  it("pago depois de cancelado: o pedido continua cancelado, com aviso interno", async () => {
    const { ctx } = mockCtx();
    const { code, token } = await newOrder(ctx);
    const cookie = await adminCookie(ctx);
    const [row] = (await call(ctx, "GET", `/api/admin/orders?q=${code}`, { cookie })).body.orders;
    await call(ctx, "PATCH", `/api/admin/orders/${row.id}`, { cookie, json: { status: "canceled" } });
    assert.equal((await pay(ctx, code, token)).body.error.code, "cannot_pay");
    mockOf(ctx).simulate({ orderCode: code, amountCents: 19900, status: "approved" });
    const res = await call(ctx, "POST", `/api/admin/orders/${row.id}/payment/sync`, { cookie, json: {} });
    assert.equal(res.status, 200);
    assert.equal(res.body.status, "canceled");
    assert.ok(res.body.timeline.some((e: { note?: string }) => e.note?.includes("num pedido cancelado")));
  });

  it("MODEL_AUTO=confirmed: o pagamento aprovado também dispara o arquivo 3D", async () => {
    const { ctx } = mockCtx({ MODEL_AUTO: "confirmed" });
    const { code, token } = await newOrder(ctx);
    mockOf(ctx).simulate({ orderCode: code, amountCents: 19900, status: "approved" });
    await sync(ctx, code, token);
    const cookie = await adminCookie(ctx);
    const [row] = (await call(ctx, "GET", `/api/admin/orders?q=${code}`, { cookie })).body.orders;
    const detail = (await call(ctx, "GET", `/api/admin/orders/${row.id}`, { cookie })).body;
    assert.notEqual(detail.items[0].model.status, "none");
  });

  it("link errado não revela o pedido; sem pagamento ligado o site não oferece pagar", async () => {
    const { ctx } = mockCtx();
    const { code } = await newOrder(ctx);
    assert.equal((await pay(ctx, code, "token-errado-123456")).status, 404);
    assert.equal((await sync(ctx, code, "token-errado-123456")).status, 404);

    const off = makeCtx();
    const plain = await newOrder(off.ctx);
    assert.equal(plain.order.canPay, false);
    const res = await pay(off.ctx, plain.code, plain.token);
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, "payments_disabled");
    // o checkout simulado não existe fora do modo simulado
    assert.equal((await call(off.ctx, "GET", "/api/payments/mock/checkout?ref=CP-AAAAAA&valor=1&volta=x")).status, 404);
  });

  it("o checkout simulado só volta para o próprio site", async () => {
    const { ctx } = mockCtx();
    const { code } = await newOrder(ctx);
    const evil = new URLSearchParams({ ref: code, valor: "24000", volta: "https://golpe.exemplo/pedido", acao: "aprovar" });
    const res = await call(ctx, "POST", "/api/payments/mock/checkout", {
      body: evil.toString(),
      headers: { "content-type": "application/x-www-form-urlencoded" },
    });
    assert.equal(res.status, 400);
  });
});

// ───────── Mercado Pago (API simulada com fetch falso) ─────────

type Captured = { url: string; method: string; headers: Headers; body?: unknown };

function fakeMercadoPago(payments: Record<string, unknown>, opts: { failWith?: number } = {}) {
  const calls: Captured[] = [];
  const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({
      url,
      method: init?.method ?? "GET",
      headers: new Headers(init?.headers),
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    if (opts.failWith) return new Response(JSON.stringify({ message: "erro" }), { status: opts.failWith });
    if (url.endsWith("/checkout/preferences")) {
      return Response.json({ id: "123-pref", init_point: "https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=123-pref" });
    }
    const one = /\/v1\/payments\/(\d+)$/.exec(url);
    if (one) return payments[one[1]] ? Response.json(payments[one[1]]) : new Response("{}", { status: 404 });
    if (url.includes("/v1/payments/search")) {
      const ref = new URL(url).searchParams.get("external_reference");
      return Response.json({ results: Object.values(payments).filter((p) => (p as { external_reference?: string }).external_reference === ref) });
    }
    return new Response("{}", { status: 404 });
  }) as typeof fetch;
  return { calls, fetchFn };
}

function mpCtx(payments: Record<string, unknown>, env: TestEnv = {}, opts: { failWith?: number } = {}) {
  const made = makeCtx({ MERCADOPAGO_ACCESS_TOKEN: FAKE_TOKEN, SITE_URL: "https://loja.exemplo", ...env });
  const fake = fakeMercadoPago(payments, opts);
  made.ctx.payments = createMercadoPagoProvider(made.ctx.config, fake.fetchFn);
  return { ...made, ...fake };
}

const mpPayment = (id: number, ref: string, status: string, amount = 199) => ({
  id,
  status,
  status_detail: status === "approved" ? "accredited" : "cc_rejected_other_reason",
  external_reference: ref,
  transaction_amount: amount,
  currency_id: "BRL",
  payment_method_id: "pix",
  payment_type_id: "bank_transfer",
  installments: 1,
  date_created: "2026-10-13T12:00:00.000-03:00",
  date_approved: status === "approved" ? "2026-10-13T12:01:00.000-03:00" : null,
});

const notify = (ctx: Ctx, query: string, opts: { headers?: Record<string, string>; json?: unknown } = {}) =>
  call(ctx, "POST", `/api/payments/mercadopago/webhook${query}`, { anonymous: true, ip: "54.88.218.97", ...opts });

describe("pagamento: Mercado Pago", () => {
  it("a preferência leva o pedido, os itens, a volta, o aviso, até 6x e sem boleto", async () => {
    const { ctx, calls } = mpCtx({});
    const { code, token } = await newOrder(ctx);
    const res = await pay(ctx, code, token);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.match(res.body.url, /^https:\/\/www\.mercadopago\.com\.br\//);

    const created = calls.find((c) => c.url.endsWith("/checkout/preferences"))!;
    assert.equal(created.method, "POST");
    assert.equal(created.headers.get("authorization"), `Bearer ${FAKE_TOKEN}`);
    const body = created.body as ReturnType<typeof preferenceBody>;
    assert.equal(body.external_reference, code);
    assert.equal(body.items.length, 1);
    assert.equal(body.items[0].unit_price, 199);
    assert.equal(body.items[0].currency_id, "BRL");
    assert.equal(body.items[0].title, "Escultura 3D de Thor");
    assert.equal(body.back_urls.success, `https://loja.exemplo/pedido?c=${code}&t=${token}&pagamento=retorno`);
    assert.equal(body.auto_return, "approved");
    assert.equal(body.notification_url, "https://loja.exemplo/api/payments/mercadopago/webhook");
    assert.equal(body.payment_methods.installments, 6);
    assert.deepEqual(body.payment_methods.excluded_payment_types, [{ id: "ticket" }]);
    assert.equal(body.payer.email, "ana@exemplo.com");
    assert.deepEqual(body.payer.phone, { area_code: "19", number: "999991234" });
    assert.equal(body.statement_descriptor, "AUMORDEPATAS");
    // antes de abrir, conferiu se já não estava pago
    assert.ok(calls.some((c) => c.url.includes("/v1/payments/search?external_reference=" + code)));
  });

  it("no localhost não pede volta automática nem aviso; no modo de teste não manda o e-mail do cliente", () => {
    const input = {
      orderCode: "CP-AAAAAA",
      items: [{ id: "1", title: "Escultura", unitCents: 19990 }],
      payer: { name: "Maria Souza Lima", email: "maria@exemplo.com" },
      returnUrl: "http://localhost:8888/pedido?c=CP-AAAAAA&t=x&pagamento=retorno",
      expiresAt: new Date("2026-11-25T15:00:00Z"),
      maxInstallments: 6,
    };
    const body = preferenceBody(input, true);
    assert.equal(body.auto_return, undefined);
    assert.equal(body.notification_url, undefined);
    assert.equal(body.payer.email, undefined);
    assert.deepEqual([body.payer.name, body.payer.surname], ["Maria", "Souza Lima"]);
    assert.equal(body.items[0].unit_price, 199.9);
    assert.equal(body.expiration_date_to, "2026-11-25T12:00:00.000-03:00");
    assert.equal(preferenceBody(input, false).payer.email, "maria@exemplo.com");
  });

  it("o aviso de pagamento aprovado confirma o pedido (o pagamento é buscado no Mercado Pago)", async () => {
    const payments: Record<string, unknown> = {};
    const { ctx, calls } = mpCtx(payments);
    const { code, token } = await newOrder(ctx);
    payments["123456789"] = mpPayment(123456789, code, "approved");

    const res = await notify(ctx, "?data.id=123456789&type=payment", {
      json: { action: "payment.updated", type: "payment", data: { id: "123456789" } },
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body, { ok: true });
    assert.ok(calls.some((c) => c.url.endsWith("/v1/payments/123456789")));
    const order = (await call(ctx, "GET", `/api/orders/${code}?t=${token}`)).body;
    assert.equal(order.status, "confirmed");
    assert.equal(order.payment.status, "approved");
    assert.equal(order.payment.paidAt, "2026-10-13T12:01:00.000-03:00");

    // o mesmo aviso de novo (o Mercado Pago repete): nada muda
    const before = order.timeline.length;
    await notify(ctx, "?data.id=123456789&type=payment");
    assert.equal((await call(ctx, "GET", `/api/orders/${code}?t=${token}`)).body.timeline.length, before);
  });

  it("formato antigo (topic=payment&id=) também vale; merchant_order e pagamento de fora são ignorados com 200", async () => {
    const payments: Record<string, unknown> = {};
    const { ctx, calls } = mpCtx(payments);
    const { code, token } = await newOrder(ctx);
    payments["555"] = mpPayment(555, code, "approved");
    payments["777"] = mpPayment(777, "OUTRO-SISTEMA", "approved");

    assert.equal((await notify(ctx, "?topic=merchant_order&id=999")).body.ignored, "not_a_payment");
    assert.equal((await notify(ctx, "?data.id=404404&type=payment")).body.ignored, "unknown_payment");
    assert.equal((await notify(ctx, "?data.id=777&type=payment")).body.ignored, "unknown_order");
    const before = calls.length;
    assert.equal((await notify(ctx, "?type=payment&data.id=../../users/me")).body.ignored, "not_a_payment");
    assert.equal(calls.length, before, "id fora do formato não chama a API");

    assert.equal((await notify(ctx, "?topic=payment&id=555")).status, 200);
    assert.equal((await call(ctx, "GET", `/api/orders/${code}?t=${token}`)).body.status, "confirmed");
  });

  it("aviso forjado não paga nada: o que vale é o pagamento buscado (recusado, de outro valor)", async () => {
    const payments: Record<string, unknown> = {};
    const { ctx } = mpCtx(payments);
    const { code, token } = await newOrder(ctx);
    payments["900"] = mpPayment(900, code, "rejected");
    // o corpo diz "aprovado", mas o servidor só usa o id e pergunta ao Mercado Pago
    await notify(ctx, "?data.id=900&type=payment", { json: { type: "payment", data: { id: "900", status: "approved" } } });
    const order = (await call(ctx, "GET", `/api/orders/${code}?t=${token}`)).body;
    assert.equal(order.status, "new");
    assert.equal(order.payment.status, "rejected");
  });

  it("com MERCADOPAGO_WEBHOOK_SECRET a assinatura é conferida: errada = 401, sem buscar nada", async () => {
    const payments: Record<string, unknown> = {};
    const secret = "segredo-do-webhook";
    const { ctx, calls } = mpCtx(payments, { MERCADOPAGO_WEBHOOK_SECRET: secret });
    const { code, token } = await newOrder(ctx);
    payments["4242"] = mpPayment(4242, code, "approved");
    const ts = "1704908010";
    const requestId = "bb56a2f1-6aae-46ac-982e-9dcd3581d08e";
    const sign = (id: string) =>
      createHmac("sha256", secret).update(`id:${id};request-id:${requestId};ts:${ts};`).digest("hex");

    const before = calls.length;
    const bad = await notify(ctx, "?data.id=4242&type=payment", {
      headers: { "x-signature": `ts=${ts},v1=${sign("9999")}`, "x-request-id": requestId },
    });
    assert.equal(bad.status, 401);
    assert.equal(calls.length, before);

    const good = await notify(ctx, "?data.id=4242&type=payment", {
      headers: { "x-signature": `ts=${ts},v1=${sign("4242")}`, "x-request-id": requestId },
    });
    assert.equal(good.status, 200);
    assert.equal((await call(ctx, "GET", `/api/orders/${code}?t=${token}`)).body.status, "confirmed");
  });

  it("Mercado Pago fora do ar: o aviso responde 500 (ele tenta de novo) e o cliente vê o pedido como estava", async () => {
    const { ctx } = mpCtx({}, {}, { failWith: 500 });
    const { code, token } = await newOrder(ctx);
    assert.equal((await notify(ctx, "?data.id=123&type=payment")).status, 500);
    const synced = await sync(ctx, code, token);
    assert.equal(synced.status, 200);
    assert.equal(synced.body.status, "new");
    const link = await pay(ctx, code, token);
    assert.equal(link.status, 502);
    assert.equal(link.body.error.code, "payment_unavailable");
  });

  it("traduz os status e o valor do Mercado Pago", () => {
    assert.equal(toProviderPayment({ ...mpPayment(1, "CP-A", "authorized"), status: "authorized" })?.status, "in_process");
    assert.equal(toProviderPayment({ ...mpPayment(1, "CP-A", "x"), status: "charged_back" })?.status, "charged_back");
    assert.equal(toProviderPayment({ ...mpPayment(1, "CP-A", "x"), status: "desconhecido" }), null);
    assert.equal(toProviderPayment({ ...mpPayment(1, "CP-A", "approved", 19.99) })?.amountCents, 1999);
    const card = toProviderPayment({ ...mpPayment(1, "CP-A", "approved"), payment_method_id: "master", payment_type_id: "credit_card", installments: 6 });
    assert.deepEqual([card?.method, card?.installments], ["credit_card", 6]);
    assert.equal(mpDate(new Date("2026-01-01T02:30:00Z")), "2025-12-31T23:30:00.000-03:00");
  });

  it("com desconto (da promoção ou do voucher) vai uma linha só, com o total exato", () => {
    const base = { id: "o1", code: "CP-AAAAAA", items: [], voucherDiscountCents: 0 } as never as Parameters<typeof checkoutItems>[0];
    const items = [
      { id: "i1", sizeId: "media", poseId: "sentado", colorId: "bege", petName: "Thor", unitCents: 24000 },
      { id: "i2", sizeId: "media", poseId: "sentado", colorId: "cafe", petName: "Luna", unitCents: 24000 },
    ] as never as Parameters<typeof checkoutItems>[0]["items"];
    const plain = checkoutItems({ ...base, items, estimateCents: 48000, discountCents: 0 });
    assert.deepEqual(plain.map((i) => [i.title, i.unitCents]), [["Escultura 3D de Thor", 24000], ["Escultura 3D de Luna", 24000]]);
    const discounted = checkoutItems({ ...base, items, estimateCents: 45600, discountCents: 2400 });
    assert.equal(discounted.length, 1);
    assert.equal(discounted[0].unitCents, 45600);
    assert.match(discounted[0].description ?? "", /Thor, Luna/);
    // promoção e voucher: 480 − 24 = 456 → 10% = 45,60
    const both = checkoutItems({ ...base, items, estimateCents: 41040, discountCents: 2400, voucherDiscountCents: 4560 });
    assert.deepEqual(both.map((i) => i.unitCents), [41040]);
    assert.match(both[0].description ?? "", /com R\$\s?24,00 de desconto, R\$\s?45,60 de desconto do voucher/);
    // só o voucher, numa escultura
    const one = checkoutItems({ ...base, items: [items[0]], estimateCents: 21600, discountCents: 0, voucherDiscountCents: 2400 });
    assert.deepEqual(one.map((i) => i.unitCents), [21600]);
    assert.match(one[0].description ?? "", /com R\$\s?24,00 de desconto do voucher/);
  });

  it("o frete vai como uma linha própria; com desconto, entra na linha única e é citado", () => {
    const base = { id: "o1", code: "CP-AAAAAA", items: [], voucherDiscountCents: 0 } as never as Parameters<typeof checkoutItems>[0];
    const items = [
      { id: "i1", sizeId: "media", poseId: "sentado", colorId: "bege", petName: "Thor", unitCents: 24000 },
      { id: "i2", sizeId: "media", poseId: "sentado", colorId: "cafe", petName: "Luna", unitCents: 24000 },
    ] as never as Parameters<typeof checkoutItems>[0]["items"];
    const shipping = { zoneId: "sp", label: "Estado de São Paulo", cents: 2500 };
    const lines = checkoutItems({ ...base, items, shipping, estimateCents: 50500, discountCents: 0 });
    assert.deepEqual(lines.map((i) => [i.id, i.title, i.unitCents]), [
      ["i1", "Escultura 3D de Thor", 24000],
      ["i2", "Escultura 3D de Luna", 24000],
      ["frete", "Frete (Estado de São Paulo)", 2500],
    ]);
    const one = checkoutItems({ ...base, items, shipping, estimateCents: 48100, discountCents: 2400 });
    assert.equal(one.length, 1);
    assert.equal(one[0].unitCents, 48100);
    assert.match(one[0].description ?? "", /R\$\s?24,00 de desconto, frete de R\$\s?25,00 incluso/);
  });
});

describe("frete pelo site (tabela por CEP)", () => {
  const local = frete.zones.find((z) => z.id === "local")!.priceCents;

  it("na entrega, o servidor soma o frete do CEP ao total e o Mercado Pago cobra tudo, com a linha do frete", async () => {
    const { ctx } = mockCtx();
    const { code, token, order } = await newOrder(ctx, "ana@exemplo.com", CUSTOMER);
    assert.deepEqual(order.shipping, { zoneId: "local", label: "Indaiatuba", cents: local });
    assert.equal(order.deliveryMethod, "entrega");
    assert.equal(order.estimateCents, 19900 + local);
    assert.equal(order.canPay, true);

    const stored = await ctx.store.getOrderByCode(code);
    assert.deepEqual(checkoutItems(stored!).map((i) => [i.id, i.unitCents]).at(-1), ["frete", local]);
    const link = await pay(ctx, code, token);
    assert.equal(new URL(link.body.url, "http://localhost").searchParams.get("valor"), String(19900 + local));
    mockOf(ctx).simulate({ orderCode: code, amountCents: 19900 + local, status: "approved", method: "pix" });
    const after = await sync(ctx, code, token);
    assert.deepEqual([after.body.status, after.body.payment.paidCents], ["confirmed", 19900 + local]);
  });

  it("pago sem o frete (valor menor que o total) não confirma o pedido: o dono recebe o aviso", async () => {
    const { ctx } = mockCtx();
    const { code, token } = await newOrder(ctx, "ana@exemplo.com", CUSTOMER);
    mockOf(ctx).simulate({ orderCode: code, amountCents: 19900, status: "approved", method: "pix" });
    const after = await sync(ctx, code, token);
    assert.equal(after.body.status, "new");
    const admin = await call(ctx, "GET", `/api/admin/orders/${(await ctx.store.getOrderByCode(code))!.id}`, { cookie: await adminCookie(ctx) });
    assert.ok(admin.body.timeline.some((e: { note?: string }) => /valor diferente do pedido/.test(e.note ?? "")));
  });

  it("o CEP decide a faixa; na retirada não há frete; o navegador não escolhe o valor", async () => {
    const { ctx } = mockCtx();
    const far = await newOrder(ctx, "ana@exemplo.com", { ...CUSTOMER, address: { ...CUSTOMER.address, cep: "69005-000", city: "Manaus", state: "AM" }, shipping: { cents: 1 }, estimateCents: 1 });
    assert.equal(far.order.shipping.zoneId, "brasil");
    assert.equal(far.order.estimateCents, 19900 + frete.fallback.priceCents);
    const pickup = await newOrder(ctx, "bia@exemplo.com", PICKUP);
    assert.equal(pickup.order.shipping, undefined);
    assert.equal(pickup.order.deliveryMethod, "retirada");
    assert.equal(pickup.order.estimateCents, 19900);
  });

  it("com voucher e entrega, o desconto não vale para o frete", async () => {
    const { ctx } = mockCtx();
    const cookie = await adminCookie(ctx);
    const batch = await call(ctx, "POST", "/api/admin/vouchers/batch", { cookie, json: { count: 1, label: "Natal 2026" } });
    const as = "ana@exemplo.com";
    const ip = netOf();
    const id = await readyPreview(ctx, { as, ip });
    const res = await call(ctx, "POST", "/api/orders", {
      as,
      ip,
      json: { previewIds: [id], customer: CUSTOMER, consent: true, voucherCode: batch.body.vouchers[0].code },
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    // Média: 199 − 19,90 (10%) = 179,10, mais o frete inteiro
    assert.equal(res.body.order.voucherDiscountCents, 1990);
    assert.equal(res.body.order.estimateCents, 17910 + local);
    assert.equal(res.body.order.canPay, true);
    const stored = await ctx.store.getOrderByCode(res.body.order.code);
    assert.deepEqual(checkoutItems(stored!).map((i) => i.unitCents), [17910 + local]);
  });
});

describe("pagamento e voucher juntos", () => {
  const sculpture = (sizeId: string) => ({ sizeId, poseId: "sentado", colorId: "bege", petName: "Thor" });

  async function voucherOrder(ctx: Ctx, sizes: string[], customer: object = PICKUP) {
    const cookie = await adminCookie(ctx);
    const batch = await call(ctx, "POST", "/api/admin/vouchers/batch", { cookie, json: { count: 1, label: "Natal 2026" } });
    const code = batch.body.vouchers[0].code as string;
    const as = "ana@exemplo.com";
    const ip = netOf();
    const ids: string[] = [];
    for (const size of sizes) ids.push(await readyPreview(ctx, { as, ip, options: sculpture(size) }));
    const res = await call(ctx, "POST", "/api/orders", {
      as,
      ip,
      json: { previewIds: ids, customer, consent: true, voucherCode: code },
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return { order: res.body.order, token: res.body.token as string, code: res.body.order.code as string };
  }

  it("o Mercado Pago cobra o total já com os 10% do voucher e, pago, o pedido é confirmado", async () => {
    const { ctx } = mockCtx();
    const { order, token, code } = await voucherOrder(ctx, ["grande"]);
    assert.deepEqual([order.voucherDiscountCents, order.estimateCents, order.canPay], [2400, 21600, true]);
    const res = await pay(ctx, code, token);
    assert.equal(res.status, 200);
    assert.equal(new URL(res.body.url, "http://localhost").searchParams.get("valor"), "21600");
    mockOf(ctx).simulate({ orderCode: code, amountCents: 21600, status: "approved", method: "pix" });
    const after = await sync(ctx, code, token);
    assert.deepEqual([after.body.status, after.body.payment.status, after.body.payment.paidCents], ["confirmed", "approved", 21600]);
  });

  it("pago no preço cheio, sem o desconto, não confirma: o valor tem de ser o do pedido", async () => {
    const { ctx } = mockCtx();
    const { token, code } = await voucherOrder(ctx, ["grande", "media"]);
    // 240 + 199 − 19,90 (promoção) = 419,10 → voucher 41,91 → 377,19
    mockOf(ctx).simulate({ orderCode: code, amountCents: 24000 + 19900, status: "approved", method: "pix" });
    const after = await sync(ctx, code, token);
    assert.equal(after.body.status, "new");
    assert.equal(after.body.estimateCents, 37719);
  });
});
