import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { catalog } from "../../content/estatua";
import type { Ctx } from "../context";
import { CUSTOMER, OPTIONS, PICKUP, call, fakeJpeg, makeCtx, readyPreview } from "./helpers";

const WHITE = { ...OPTIONS, colorId: "branco" };

/** Faz de conta que o branco ainda estava à venda (prévias criadas antes de 02/12/2026). */
async function whileWhiteOnSale<T>(work: () => Promise<T>): Promise<T> {
  const index = catalog.retiredColors.findIndex((c) => c.id === "branco");
  const [white] = catalog.retiredColors.splice(index, 1);
  catalog.colors.push(white);
  try {
    return await work();
  } finally {
    catalog.colors.splice(catalog.colors.indexOf(white), 1);
    catalog.retiredColors.splice(index, 0, white);
  }
}

async function uploadedPreview(ctx: Ctx, options: Record<string, unknown>): Promise<string> {
  const created = await call(ctx, "POST", "/api/previews", { json: { options } });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const id = created.body.id as string;
  assert.equal((await call(ctx, "PUT", `/api/previews/${id}/photo`, { body: fakeJpeg() as BodyInit })).status, 200);
  return id;
}

describe("cores que saíram da loja (o dono não tem o filamento)", () => {
  it("nova prévia em branco ou preto é recusada com um aviso claro, sem gastar com IA", async () => {
    const { ctx } = makeCtx();
    for (const colorId of ["branco", "preto"]) {
      const created = await call(ctx, "POST", "/api/previews", { json: { options: { ...OPTIONS, colorId } } });
      assert.equal(created.status, 400);
      assert.match(created.body.error.message, /saiu da loja: não temos mais esse filamento/);
    }
    const ok = await call(ctx, "POST", "/api/previews", { json: { options: { ...OPTIONS, colorId: "cafe" } } });
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
  });

  it("prévia antiga em branco: não gera, não gera outra igual e não vira pedido; dá para gerar de novo em outra cor", async () => {
    const { ctx } = makeCtx();
    const [queued, ready] = await whileWhiteOnSale(async () => [await uploadedPreview(ctx, WHITE), await readyPreview(ctx, { options: WHITE })]);
    let submitted = 0;
    const image = ctx.providers.image;
    ctx.providers.image = { ...image, async submit(...args) { submitted++; return image.submit(...args); } };

    const started = await call(ctx, "POST", `/api/previews/${queued}/start`);
    assert.equal(started.status, 409);
    assert.equal(started.body.error.code, "product_unavailable");
    assert.match(started.body.error.message, /A cor Branco saiu da loja/);

    const same = await call(ctx, "POST", `/api/previews/${ready}/regenerate`, { json: {} });
    assert.equal(same.status, 409);
    assert.equal(submitted, 0);

    const order = await call(ctx, "POST", "/api/orders", { json: { previewIds: [ready], customer: PICKUP, consent: true } });
    assert.equal(order.status, 409);
    assert.equal(order.body.error.code, "product_unavailable");

    // a mesma foto, numa cor à venda
    const other = await call(ctx, "POST", `/api/previews/${ready}/regenerate`, { json: { options: { ...OPTIONS, colorId: "cinza" } } });
    assert.equal(other.status, 201, JSON.stringify(other.body));
    assert.equal(other.body.options.colorId, "cinza");
    assert.equal(submitted, 1);
  });

  it("pedido feito antes da troca continua aparecendo com o nome da cor", async () => {
    const { ctx } = makeCtx();
    const order = await whileWhiteOnSale(async () => {
      const id = await readyPreview(ctx, { options: WHITE });
      return call(ctx, "POST", "/api/orders", { json: { previewIds: [id], customer: CUSTOMER, consent: true } });
    });
    assert.equal(order.status, 201, JSON.stringify(order.body));
    const page = await call(ctx, "GET", `/api/orders/${order.body.order.code}?t=${order.body.token}`);
    assert.equal(page.status, 200, JSON.stringify(page.body));
    assert.equal(page.body.items[0].colorId, "branco");
  });
});
