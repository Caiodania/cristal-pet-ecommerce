import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { OWNER_ORDER_NOTE } from "../services/orders";
import { CUSTOMER, OPTIONS, OWNER, PICKUP, call, makeCtx, readyPreview } from "./helpers";

// A conta do dono (e-mail em ADMIN_EMAILS) não tem as travas de cliente:
// prévias sem limite e pedido sem pagamento, que já entra confirmado.

const MEL = { ...OPTIONS, petName: "Mel" };

describe("conta do dono: prévias sem limite", () => {
  it("a sessão do dono diz 'ilimitadas'; a do cliente continua com a cota de 3", async () => {
    const { ctx } = makeCtx();
    const owner = await call(ctx, "GET", "/api/auth/me", { as: OWNER });
    assert.equal(owner.body.user.isAdmin, true);
    assert.equal(owner.body.quota.unlimited, true);
    assert.ok(owner.body.quota.remaining > 1000);

    const customer = await call(ctx, "GET", "/api/auth/me", { as: "cliente@exemplo.com" });
    assert.equal(customer.body.quota.unlimited, undefined);
    assert.deepEqual(customer.body.quota, { limit: 3, used: 0, remaining: 3 });
  });

  it("o dono gera mais prévias que a cota de cliente; o cliente para na 4ª", async () => {
    const { ctx } = makeCtx();
    for (let i = 0; i < 5; i++) await readyPreview(ctx, { as: OWNER, options: MEL });
    const me = await call(ctx, "GET", "/api/auth/me", { as: OWNER });
    assert.equal(me.body.quota.used, 5);
    assert.equal(me.body.quota.unlimited, true);

    for (let i = 0; i < 3; i++) await readyPreview(ctx, { as: "cliente@exemplo.com" });
    const blocked = await call(ctx, "POST", "/api/previews", { as: "cliente@exemplo.com", json: { options: OPTIONS } });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.body.error.code, "quota_exceeded");
  });

  it("'gerar outra' também não tem limite para o dono", async () => {
    const { ctx } = makeCtx({ PREVIEWS_PER_ACCOUNT: "1" });
    const first = await readyPreview(ctx, { as: OWNER });
    for (let i = 0; i < 3; i++) {
      const again = await call(ctx, "POST", `/api/previews/${first}/regenerate`, { as: OWNER, json: {} });
      assert.equal(again.status, 201, JSON.stringify(again.body));
    }
  });

  it("o limite por rede não vale para o dono (mesma conexão de um cliente barrado)", async () => {
    const { ctx } = makeCtx({ PREVIEWS_PER_DAY_PER_IP: "2" });
    const ip = "198.51.100.20";
    for (let i = 0; i < 2; i++) {
      assert.equal((await call(ctx, "POST", "/api/previews", { as: `c${i}@exemplo.com`, ip, json: { options: OPTIONS } })).status, 201);
    }
    assert.equal((await call(ctx, "POST", "/api/previews", { as: "c9@exemplo.com", ip, json: { options: OPTIONS } })).status, 429);
    for (let i = 0; i < 3; i++) await readyPreview(ctx, { as: OWNER, ip });
  });

  it("as prévias do dono não gastam o limite da rede: um cliente no Wi-Fi da loja continua gerando", async () => {
    const { ctx } = makeCtx({ PREVIEWS_PER_DAY_PER_IP: "2" });
    const shop = "198.51.100.30";
    for (let i = 0; i < 4; i++) await readyPreview(ctx, { as: OWNER, ip: shop });
    for (let i = 0; i < 2; i++) {
      const res = await call(ctx, "POST", "/api/previews", { as: `cliente${i}@exemplo.com`, ip: shop, json: { options: OPTIONS } });
      assert.equal(res.status, 201, JSON.stringify(res.body));
    }
  });

  it("o teto diário de gasto com IA não barra o dono (barra os clientes)", async () => {
    const { ctx } = makeCtx({ PREVIEW_DAILY_BUDGET_CENTS: "100" });
    const other = await ctx.store.upsertProfile({ id: "conta-anterior", email: "anterior@exemplo.com" });
    const spent = await ctx.store.reservePreview(
      { publicId: "gasto-anterior", userId: other.id, ipHash: "x", options: OPTIONS, imageProvider: "mock" },
      3,
    );
    await ctx.store.updatePreview(spent.publicId, { imageCostCents: 100 });

    const customer = await call(ctx, "POST", "/api/previews", { json: { options: OPTIONS } });
    assert.equal(customer.status, 503);
    assert.equal(customer.body.error.code, "budget_exceeded");
    await readyPreview(ctx, { as: OWNER });
  });

  it("cor fora de linha continua recusada para o dono (não há filamento)", async () => {
    const { ctx } = makeCtx();
    const res = await call(ctx, "POST", "/api/previews", { as: OWNER, json: { options: { ...OPTIONS, colorId: "marrom" } } });
    assert.equal(res.status, 400);
  });

  it("no painel, a conta do dono aparece como 'sem limite'", async () => {
    const { ctx } = makeCtx();
    await call(ctx, "GET", "/api/auth/me", { as: "cliente@exemplo.com" });
    const users = await call(ctx, "GET", "/api/admin/users", { as: OWNER });
    assert.equal(users.status, 200);
    const owner = users.body.users.find((u: { email: string }) => u.email === OWNER);
    const customer = users.body.users.find((u: { email: string }) => u.email === "cliente@exemplo.com");
    assert.equal(owner.owner, true);
    assert.equal(customer.owner, undefined);
  });
});

describe("conta do dono: pedido sem pagamento", () => {
  it("com o pagamento ligado, o pedido do dono entra confirmado, sem pagamento e sem botão de pagar", async () => {
    const { ctx } = makeCtx({ PAYMENT_PROVIDER: "mock" });
    const id = await readyPreview(ctx, { as: OWNER });
    const res = await call(ctx, "POST", "/api/orders", {
      as: OWNER,
      json: { previewIds: [id], customer: CUSTOMER, skipPayment: true },
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const order = res.body.order;
    assert.equal(order.status, "confirmed");
    assert.equal(order.canPay, false);
    assert.equal(order.payment, undefined);
    assert.deepEqual(order.timeline.map((e: { status: string }) => e.status), ["new", "confirmed"]);
    assert.equal(order.timeline[1].note, OWNER_ORDER_NOTE);
    // o valor continua registrado (com o frete), para o controle do dono
    assert.equal(order.estimateCents, 24000 + 1000);

    // não dá para abrir o pagamento depois
    const pay = await call(ctx, "POST", `/api/orders/${order.code}/pay?t=${res.body.token}`);
    assert.equal(pay.status, 409);
  });

  it("o dono não precisa aceitar a política de privacidade da própria loja", async () => {
    const { ctx } = makeCtx();
    const id = await readyPreview(ctx, { as: OWNER });
    const res = await call(ctx, "POST", "/api/orders", { as: OWNER, json: { previewIds: [id], customer: PICKUP, skipPayment: true } });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.order.status, "confirmed");
  });

  it("o dono pode testar o pagamento: sem skipPayment o pedido é como o de um cliente", async () => {
    const { ctx } = makeCtx({ PAYMENT_PROVIDER: "mock" });
    const id = await readyPreview(ctx, { as: OWNER });
    const res = await call(ctx, "POST", "/api/orders", {
      as: OWNER,
      json: { previewIds: [id], customer: PICKUP, consent: true, skipPayment: false },
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.order.status, "new");
    assert.equal(res.body.order.canPay, true);
  });

  it("cliente que manda skipPayment: o servidor ignora, o pedido fica esperando o pagamento", async () => {
    const { ctx } = makeCtx({ PAYMENT_PROVIDER: "mock" });
    const id = await readyPreview(ctx);
    const res = await call(ctx, "POST", "/api/orders", {
      json: { previewIds: [id], customer: PICKUP, consent: true, skipPayment: true },
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.order.status, "new");
    assert.equal(res.body.order.canPay, true);
    assert.equal(res.body.order.timeline.length, 1);
  });

  it("cliente sem aceitar a política continua recusado; skipPayment que não é verdadeiro/falso é recusado", async () => {
    const { ctx } = makeCtx();
    const id = await readyPreview(ctx);
    const noConsent = await call(ctx, "POST", "/api/orders", { json: { previewIds: [id], customer: PICKUP } });
    assert.equal(noConsent.status, 400);
    assert.equal(noConsent.body.error.code, "consent_required");
    const bad = await call(ctx, "POST", "/api/orders", { as: OWNER, json: { previewIds: [], customer: PICKUP, skipPayment: "sim" } });
    assert.equal(bad.status, 400);
  });

  it("o pedido do dono aparece no painel como confirmado", async () => {
    const { ctx } = makeCtx();
    const id = await readyPreview(ctx, { as: OWNER });
    const made = await call(ctx, "POST", "/api/orders", { as: OWNER, json: { previewIds: [id], customer: CUSTOMER, skipPayment: true } });
    const list = await call(ctx, "GET", "/api/admin/orders?status=confirmed", { as: OWNER });
    assert.equal(list.status, 200);
    assert.ok(list.body.orders.some((o: { code: string }) => o.code === made.body.order.code));
  });
});
