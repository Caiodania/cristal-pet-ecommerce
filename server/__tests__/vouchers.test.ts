import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Ctx } from "../context";
import { PICKUP, adminCookie, call, makeCtx, readyPreview } from "./helpers";

const DAY = 24 * 60 * 60 * 1000;
const sculpture = (sizeId: string) => ({ sizeId, poseId: "sentado", colorId: "bege", petName: "Thor" });

/** Cada conta usa a sua rede (o limite de prévias por rede tem teste próprio). */
let nets = 0;
const netOf = () => `198.51.100.${++nets}`;

async function newVoucher(ctx: Ctx, json: Record<string, unknown> = {}) {
  const res = await call(ctx, "POST", "/api/admin/vouchers", { cookie: await adminCookie(ctx), json });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body;
}

async function order(ctx: Ctx, as: string, previewIds: string[], voucherCode?: string, ip = netOf()) {
  return call(ctx, "POST", "/api/orders", {
    as,
    ip,
    json: { previewIds, customer: PICKUP, consent: true, voucherCode },
  });
}

describe("vouchers: painel do dono", () => {
  it("só o dono enxerga: para cliente e visitante as rotas não existem (404)", async () => {
    const { ctx } = makeCtx();
    assert.equal((await call(ctx, "GET", "/api/admin/vouchers", { as: "ana@exemplo.com" })).status, 404);
    assert.equal((await call(ctx, "POST", "/api/admin/vouchers", { as: "ana@exemplo.com", json: {} })).status, 404);
    assert.equal((await call(ctx, "GET", "/api/admin/vouchers", { anonymous: true })).status, 404);
  });

  it("gera o código sozinho, aceita um código próprio e recusa código repetido", async () => {
    const { ctx } = makeCtx();
    const auto = await newVoucher(ctx);
    assert.match(auto.code, /^AUMOR-[A-HJ-NP-Z2-9]{8}$/);
    assert.deepEqual([auto.maxUses, auto.uses, auto.status], [1, 0, "active"]);

    const custom = await newVoucher(ctx, { code: " natal-2026 ", label: "Sorteio do Instagram", maxUses: 5 });
    assert.equal(custom.code, "NATAL-2026");
    assert.equal(custom.label, "Sorteio do Instagram");

    const cookie = await adminCookie(ctx);
    const again = await call(ctx, "POST", "/api/admin/vouchers", { cookie, json: { code: "Natal-2026" } });
    assert.equal(again.status, 409);
    assert.equal(again.body.error.code, "voucher_exists");

    const list = await call(ctx, "GET", "/api/admin/vouchers?q=natal", { cookie });
    assert.deepEqual(list.body.vouchers.map((v: { code: string }) => v.code), ["NATAL-2026"]);
  });

  it("valida o que o dono digita", async () => {
    const { ctx, clock } = makeCtx();
    const cookie = await adminCookie(ctx);
    const bad = (json: Record<string, unknown>) => call(ctx, "POST", "/api/admin/vouchers", { cookie, json });
    assert.equal((await bad({ code: "ab" })).status, 400);
    assert.equal((await bad({ code: "com espaço!" })).status, 400);
    assert.equal((await bad({ maxUses: 0 })).status, 400);
    assert.equal((await bad({ maxUses: 1001 })).status, 400);
    assert.equal((await bad({ expiresOn: "31/12/2026" })).status, 400);
    const yesterday = new Date(clock.ms - DAY).toISOString().slice(0, 10);
    assert.equal((await bad({ expiresOn: yesterday })).body.error.message, "Essa data de validade já passou.");
  });
});

describe("vouchers: no pedido", () => {
  it("o carrinho confere o código (maiúsculas ou não) e um código inexistente dá a mesma resposta de um desativado", async () => {
    const { ctx } = makeCtx();
    const { code } = await newVoucher(ctx, { code: "PRESENTE-ANA" });
    const ok = await call(ctx, "POST", "/api/vouchers/check", { as: "ana@exemplo.com", json: { code: "presente-ana" } });
    assert.equal(ok.status, 200);
    assert.deepEqual(ok.body, { code, pct: 10 });

    const missing = await call(ctx, "POST", "/api/vouchers/check", { as: "ana@exemplo.com", json: { code: "NAO-EXISTE" } });
    assert.equal(missing.status, 404);
    assert.equal(missing.body.error.code, "voucher_invalid");
    // sem login, nem confere
    assert.equal((await call(ctx, "POST", "/api/vouchers/check", { anonymous: true, json: { code } })).status, 401);
  });

  it("10% de desconto na escultura; o pedido guarda o código e o desconto e conta o uso", async () => {
    const { ctx } = makeCtx();
    const voucher = await newVoucher(ctx, { label: "Cliente fiel" });
    const ip = netOf();
    const preview = await readyPreview(ctx, { as: "ana@exemplo.com", ip, options: sculpture("grande") });
    const res = await order(ctx, "ana@exemplo.com", [preview], voucher.code.toLowerCase(), ip);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    // a escultura continua a Grande, no preço dela: o desconto fica no pedido
    const [item] = res.body.order.items;
    assert.deepEqual([item.sizeId, item.poseId, item.colorId, item.petName, item.unitCents], ["grande", "sentado", "bege", "Thor", 29900]);
    assert.deepEqual(
      [res.body.order.voucherCode, res.body.order.voucherDiscountCents, res.body.order.discountCents, res.body.order.estimateCents],
      [voucher.code, 2990, 0, 29900 - 2990],
    );

    const cookie = await adminCookie(ctx);
    const [listed] = (await call(ctx, "GET", "/api/admin/vouchers", { cookie })).body.vouchers;
    assert.equal(listed.uses, 1);
    assert.equal(listed.status, "used_up");
    assert.equal(listed.redemptions[0].orderCode, res.body.order.code);
    assert.equal(listed.redemptions[0].accountEmail, "ana@exemplo.com");

    const orders = (await call(ctx, "GET", `/api/admin/orders?q=${res.body.order.code}`, { cookie })).body.orders;
    assert.equal(orders[0].voucherCode, voucher.code);
    const detail = (await call(ctx, "GET", `/api/admin/orders/${orders[0].id}`, { cookie })).body;
    assert.deepEqual([detail.voucherCode, detail.voucherDiscountCents, detail.estimateCents], [voucher.code, 2990, 26910]);
    assert.deepEqual([detail.items[0].sizeId, detail.items[0].heightCm], ["grande", 20]);
    // o cliente vê o mesmo na página do pedido
    const page = await call(ctx, "GET", `/api/orders/${res.body.order.code}?t=${res.body.token}`);
    assert.deepEqual([page.body.voucherDiscountCents, page.body.estimateCents], [2990, 26910]);
  });

  it("sem voucher, o pedido não tem desconto de voucher", async () => {
    const { ctx } = makeCtx();
    const ip = netOf();
    const res = await order(ctx, "ana@exemplo.com", [await readyPreview(ctx, { as: "ana@exemplo.com", ip })], undefined, ip);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.deepEqual([res.body.order.voucherCode, res.body.order.voucherDiscountCents], [undefined, 0]);
  });

  it("o desconto vale para as esculturas do carrinho, não para os quadros", async () => {
    const { ctx } = makeCtx({ QUADROS_ENABLED: "1" }); // quadros à venda (fase 2)
    const { code } = await newVoucher(ctx, { maxUses: 10 });
    const ip = netOf();
    const big = await readyPreview(ctx, { as: "ana@exemplo.com", ip, options: sculpture("grande") });
    const small = await readyPreview(ctx, { as: "ana@exemplo.com", ip, options: sculpture("pequena") });
    const portrait = await readyPreview(ctx, {
      as: "ana@exemplo.com",
      ip,
      options: { productType: "quadro", sizeId: "30x40", styleId: "aquarela", frameId: "natural", petName: "Mel" },
    });
    const res = await order(ctx, "ana@exemplo.com", [big, small, portrait], code, ip);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    // esculturas: 299 + 149 − 14,90 (promoção) = 433,10 → 10% = 43,31; o quadro fica a combinar
    assert.deepEqual([res.body.order.discountCents, res.body.order.voucherDiscountCents], [1490, 4331]);
    assert.equal(res.body.order.estimateCents, null);
  });

  it("o tamanho de 10 cm (o antigo presente do voucher) não é vendido: ninguém cria uma prévia nele", async () => {
    const { ctx } = makeCtx();
    const res = await call(ctx, "POST", "/api/previews", { as: "ana@exemplo.com", ip: netOf(), json: { options: sculpture("mini") } });
    assert.equal(res.status, 400);
  });

  it("cada conta usa uma vez; outra conta usa enquanto houver usos; depois esgota", async () => {
    const { ctx } = makeCtx();
    const { code } = await newVoucher(ctx, { maxUses: 2 });
    const ipAna = netOf();
    const first = await order(ctx, "ana@exemplo.com", [await readyPreview(ctx, { as: "ana@exemplo.com", ip: ipAna })], code, ipAna);
    assert.equal(first.status, 201);

    const again = await order(ctx, "ana@exemplo.com", [await readyPreview(ctx, { as: "ana@exemplo.com", ip: ipAna })], code, ipAna);
    assert.equal(again.status, 409);
    assert.equal(again.body.error.code, "voucher_already_used");
    // o carrinho já avisa antes
    assert.equal((await call(ctx, "POST", "/api/vouchers/check", { as: "ana@exemplo.com", json: { code } })).body.error.code, "voucher_already_used");

    const ipBia = netOf();
    assert.equal((await order(ctx, "bia@exemplo.com", [await readyPreview(ctx, { as: "bia@exemplo.com", ip: ipBia })], code, ipBia)).status, 201);

    const ipCaio = netOf();
    const caioPreview = await readyPreview(ctx, { as: "caio@exemplo.com", ip: ipCaio });
    const used = await order(ctx, "caio@exemplo.com", [caioPreview], code, ipCaio);
    assert.equal(used.status, 409);
    assert.equal(used.body.error.code, "voucher_used_up");
    // o pedido recusado não prende a prévia: sem o voucher, ele sai normalmente
    assert.equal((await order(ctx, "caio@exemplo.com", [caioPreview], undefined, ipCaio)).status, 201);
  });

  it("vence no fim do dia escolhido e o dono pode desativar e reativar", async () => {
    const { ctx, clock } = makeCtx();
    const tomorrow = new Date(clock.ms + DAY).toISOString().slice(0, 10);
    const voucher = await newVoucher(ctx, { expiresOn: tomorrow, maxUses: 10 });
    const check = () => call(ctx, "POST", "/api/vouchers/check", { as: "ana@exemplo.com", json: { code: voucher.code } });
    assert.equal((await check()).status, 200);

    const cookie = await adminCookie(ctx);
    const off = await call(ctx, "PATCH", `/api/admin/vouchers/${voucher.id}`, { cookie, json: { active: false } });
    assert.equal(off.body.status, "disabled");
    assert.equal((await check()).body.error.code, "voucher_invalid");
    await call(ctx, "PATCH", `/api/admin/vouchers/${voucher.id}`, { cookie, json: { active: true } });
    assert.equal((await check()).status, 200);

    clock.ms += 3 * DAY;
    assert.equal((await check()).body.error.code, "voucher_expired");
    const listed = (await call(ctx, "GET", "/api/admin/vouchers", { cookie })).body.vouchers[0];
    assert.equal(listed.status, "expired");
    // estender a validade volta a valer
    const later = new Date(clock.ms + DAY).toISOString().slice(0, 10);
    await call(ctx, "PATCH", `/api/admin/vouchers/${voucher.id}`, { cookie, json: { expiresOn: later } });
    assert.equal((await check()).status, 200);
  });

  it("o limite de usos não fica abaixo do que já foi usado", async () => {
    const { ctx } = makeCtx();
    const voucher = await newVoucher(ctx, { maxUses: 3 });
    const ip = netOf();
    await order(ctx, "ana@exemplo.com", [await readyPreview(ctx, { as: "ana@exemplo.com", ip })], voucher.code, ip);
    const cookie = await adminCookie(ctx);
    const res = await call(ctx, "PATCH", `/api/admin/vouchers/${voucher.id}`, { cookie, json: { maxUses: 0 } });
    assert.equal(res.status, 400);
    const ok = await call(ctx, "PATCH", `/api/admin/vouchers/${voucher.id}`, { cookie, json: { maxUses: 1 } });
    assert.equal(ok.body.status, "used_up");
  });

  it("o desconto é nas esculturas: carrinho só com quadro é recusado", async () => {
    const { ctx } = makeCtx({ QUADROS_ENABLED: "1" });
    const { code } = await newVoucher(ctx);
    const ip = netOf();
    const portrait = await readyPreview(ctx, {
      as: "ana@exemplo.com",
      ip,
      options: { productType: "quadro", sizeId: "30x40", styleId: "aquarela", frameId: "natural", petName: "Mel" },
    });
    const res = await order(ctx, "ana@exemplo.com", [portrait], code, ip);
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, "voucher_no_sculpture");
  });

  it("poucas tentativas por conta no carrinho (ninguém descobre códigos tentando)", async () => {
    const { ctx } = makeCtx();
    let last = 0;
    for (let i = 0; i < 11; i++) {
      last = (await call(ctx, "POST", "/api/vouchers/check", { as: "ana@exemplo.com", json: { code: `TESTE-${i}0` } })).status;
    }
    assert.equal(last, 429);
  });

  it("conferir um voucher que vale não gasta tentativa (o carrinho confere sozinho a cada visita)", async () => {
    const { ctx } = makeCtx();
    const { code } = await newVoucher(ctx);
    for (let i = 0; i < 25; i++) {
      const res = await call(ctx, "POST", "/api/vouchers/check", { as: "ana@exemplo.com", json: { code } });
      assert.equal(res.status, 200, `visita ${i + 1}: ${JSON.stringify(res.body)}`);
    }
    // e as que falham continuam contando depois disso
    let last = 0;
    for (let i = 0; i < 11; i++) {
      last = (await call(ctx, "POST", "/api/vouchers/check", { as: "ana@exemplo.com", json: { code: `TESTE-${i}0` } })).status;
    }
    assert.equal(last, 429);
  });
});

describe("promoção da 2ª escultura", () => {
  it("leve 2: a mais barata sai com 10% e o servidor grava o desconto", async () => {
    const { ctx } = makeCtx();
    const ip = netOf();
    const big = await readyPreview(ctx, { as: "ana@exemplo.com", ip, options: sculpture("grande") });
    const small = await readyPreview(ctx, { as: "ana@exemplo.com", ip, options: sculpture("pequena") });
    const res = await order(ctx, "ana@exemplo.com", [big, small], undefined, ip);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.order.discountCents, 1490);
    assert.equal(res.body.order.estimateCents, 29900 + 14900 - 1490);
  });

  it("vale para todas a partir da 2ª: 3 esculturas, 10% nas duas mais baratas", async () => {
    const { ctx } = makeCtx();
    const ip = netOf();
    const ids = [
      await readyPreview(ctx, { as: "ana@exemplo.com", ip, options: sculpture("grande") }),
      await readyPreview(ctx, { as: "ana@exemplo.com", ip, options: sculpture("media") }),
      await readyPreview(ctx, { as: "ana@exemplo.com", ip, options: sculpture("pequena") }),
    ];
    const res = await order(ctx, "ana@exemplo.com", ids, undefined, ip);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.order.discountCents, 2400 + 1490);
    assert.equal(res.body.order.estimateCents, 29900 + 24000 + 14900 - 2400 - 1490);
  });

  it("com voucher, os 10% vêm por cima da promoção, no valor que sobra", async () => {
    const { ctx } = makeCtx();
    const { code } = await newVoucher(ctx);
    const ip = netOf();
    const ids = [
      await readyPreview(ctx, { as: "ana@exemplo.com", ip, options: sculpture("grande") }),
      await readyPreview(ctx, { as: "ana@exemplo.com", ip, options: sculpture("media") }),
      await readyPreview(ctx, { as: "ana@exemplo.com", ip, options: sculpture("pequena") }),
    ];
    // 299 + 240 + 149 = 688; promoção: 24,00 + 14,90; sobra 649,10 → voucher 64,91
    const res = await order(ctx, "ana@exemplo.com", ids, code, ip);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.deepEqual(res.body.order.items.map((i: { sizeId: string }) => i.sizeId), ["grande", "media", "pequena"]);
    assert.equal(res.body.order.discountCents, 2400 + 1490);
    assert.equal(res.body.order.voucherDiscountCents, 6491);
    assert.equal(res.body.order.estimateCents, 68800 - 3890 - 6491);
  });
});

describe("vouchers: lote e entrega (o repertório do dono)", () => {
  type V = { id: string; code: string; label?: string; maxUses: number; deliveredTo?: string; deliveredAt?: string; status: string };
  const codesOf = (list: { vouchers: V[] }) => list.vouchers.map((v) => v.code);

  it("gera um lote de códigos de uso único, todos diferentes, com o motivo e a validade", async () => {
    const { ctx } = makeCtx();
    const cookie = await adminCookie(ctx);
    const res = await call(ctx, "POST", "/api/admin/vouchers/batch", {
      cookie,
      json: { count: 30, label: "Natal 2026", expiresOn: "2027-01-31" },
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const batch = res.body.vouchers as V[];
    assert.equal(batch.length, 30);
    assert.equal(new Set(batch.map((v) => v.code)).size, 30);
    for (const v of batch) {
      assert.match(v.code, /^AUMOR-[A-HJ-NP-Z2-9]{8}$/);
      assert.deepEqual([v.label, v.maxUses, v.status], ["Natal 2026", 1, "active"]);
    }
    // sem motivo: o lote leva a data (para achar depois)
    const unnamed = await call(ctx, "POST", "/api/admin/vouchers/batch", { cookie, json: { count: 2 } });
    assert.equal(unnamed.body.vouchers[0].label, "Lote de 13/10/2026");

    for (const json of [{ count: 0 }, { count: 101 }, { count: 2.5 }, { count: 3, expiresOn: "2020-01-01" }]) {
      const bad = await call(ctx, "POST", "/api/admin/vouchers/batch", { cookie, json });
      assert.equal(bad.status, 400, JSON.stringify(json));
    }
    // só o dono
    assert.equal((await call(ctx, "POST", "/api/admin/vouchers/batch", { as: "ana@exemplo.com", json: { count: 1 } })).status, 404);
    assert.equal((await call(ctx, "GET", "/api/admin/vouchers/export", { as: "ana@exemplo.com" })).status, 404);

    // a busca pelo motivo traz o lote inteiro, pronto para copiar ou imprimir
    const exported = await call(ctx, "GET", "/api/admin/vouchers/export?q=natal&status=to_deliver", { cookie });
    assert.equal(exported.body.total, 30);
    assert.deepEqual(codesOf(exported.body).sort(), batch.map((v) => v.code).sort());
  });

  it("marca como entregue (para quem), separa as listas e desfaz", async () => {
    const { ctx } = makeCtx();
    const cookie = await adminCookie(ctx);
    const batch = (await call(ctx, "POST", "/api/admin/vouchers/batch", { cookie, json: { count: 3, label: "Clientes fiéis" } })).body
      .vouchers as V[];
    const [a, b] = batch;

    const given = await call(ctx, "PATCH", `/api/admin/vouchers/${a.id}`, { cookie, json: { delivered: true, deliveredTo: "Maria (Thor)" } });
    assert.equal(given.status, 200);
    assert.equal(given.body.deliveredTo, "Maria (Thor)");
    assert.ok(given.body.deliveredAt);
    // trocar só o nome não muda a data da entrega
    const renamed = await call(ctx, "PATCH", `/api/admin/vouchers/${a.id}`, { cookie, json: { delivered: true, deliveredTo: "Maria Souza" } });
    assert.equal(renamed.body.deliveredAt, given.body.deliveredAt);

    const list = async (status: string, q = "") =>
      (await call(ctx, "GET", `/api/admin/vouchers?status=${status}${q ? `&q=${encodeURIComponent(q)}` : ""}`, { cookie })).body;
    let page = await list("to_deliver");
    assert.equal(page.total, 2);
    assert.deepEqual(page.counts, { to_deliver: 2, delivered: 1, used: 0, inactive: 0, all: 3 });
    assert.deepEqual(codesOf(await list("delivered")), [a.code]);
    // a busca também acha pelo nome de quem recebeu
    assert.deepEqual(codesOf(await list("all", "souza")), [a.code]);

    // o cliente usa o código entregue: sai de "Entregues" e vai para "Usados"
    const preview = await readyPreview(ctx, { as: "maria@exemplo.com", ip: netOf(), options: sculpture("grande") });
    const used = await order(ctx, "maria@exemplo.com", [preview], a.code);
    assert.equal(used.status, 201, JSON.stringify(used.body));
    page = await list("used");
    assert.deepEqual(codesOf(page), [a.code]);
    assert.deepEqual(page.counts, { to_deliver: 2, delivered: 0, used: 1, inactive: 0, all: 3 });

    // desativado ou vencido sai de "Para entregar"
    await call(ctx, "PATCH", `/api/admin/vouchers/${b.id}`, { cookie, json: { active: false } });
    page = await list("to_deliver");
    assert.deepEqual(codesOf(page), [batch[2].code]);
    assert.deepEqual(codesOf(await list("inactive")), [b.code]);

    // desfazer a entrega volta o código para "Para entregar"
    await call(ctx, "PATCH", `/api/admin/vouchers/${batch[2].id}`, { cookie, json: { delivered: true } });
    assert.equal((await list("to_deliver")).total, 0);
    const undone = await call(ctx, "PATCH", `/api/admin/vouchers/${batch[2].id}`, { cookie, json: { delivered: false } });
    assert.equal(undone.body.deliveredAt, undefined);
    assert.equal(undone.body.deliveredTo, undefined);
    assert.deepEqual(codesOf(await list("to_deliver")), [batch[2].code]);
  });

  it("filtro desconhecido mostra todos", async () => {
    const { ctx } = makeCtx();
    const cookie = await adminCookie(ctx);
    await newVoucher(ctx);
    const res = await call(ctx, "GET", "/api/admin/vouchers?status=qualquer", { cookie });
    assert.equal(res.body.total, 1);
  });
});
