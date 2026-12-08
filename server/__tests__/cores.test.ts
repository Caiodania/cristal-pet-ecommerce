import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { catalog } from "../../content/estatua";
import type { Ctx } from "../context";
import { CUSTOMER, OPTIONS, PICKUP, call, fakeJpeg, makeCtx, readyPreview } from "./helpers";

const WHITE = { ...OPTIONS, colorId: "branco" };

/**
 * Faz de conta que o branco saiu da loja (o dono ficou sem o filamento, como
 * aconteceu de 02/12 a 07/12/2026): o que já existia nele continua existindo.
 */
async function whileWhiteRetired<T>(work: () => Promise<T>): Promise<T> {
  const index = catalog.colors.findIndex((c) => c.id === "branco");
  const [white] = catalog.colors.splice(index, 1);
  catalog.retiredColors.push(white);
  try {
    return await work();
  } finally {
    catalog.retiredColors.splice(catalog.retiredColors.indexOf(white), 1);
    catalog.colors.splice(index, 0, white);
  }
}

async function uploadedPreview(ctx: Ctx, options: Record<string, unknown>): Promise<string> {
  const created = await call(ctx, "POST", "/api/previews", { json: { options } });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const id = created.body.id as string;
  assert.equal((await call(ctx, "PUT", `/api/previews/${id}/photo`, { body: fakeJpeg() as BodyInit })).status, 200);
  return id;
}

describe("cores que saem da loja (o dono fica sem o filamento)", () => {
  it("as 5 cores de 08/12/2026 estão à venda, branco e preto inclusive", async () => {
    for (const colorId of ["branco", "bege", "cafe", "cinza", "preto"]) {
      const { ctx } = makeCtx(); // uma conta por cor (cada conta tem 3 prévias)
      const created = await call(ctx, "POST", "/api/previews", { json: { options: { ...OPTIONS, colorId } } });
      assert.equal(created.status, 201, `${colorId}: ${JSON.stringify(created.body)}`);
    }
  });

  it("o Caramelo saiu em 08/12/2026: prévia nova recusada, sem gastar com IA", async () => {
    const { ctx } = makeCtx();
    const created = await call(ctx, "POST", "/api/previews", { json: { options: { ...OPTIONS, colorId: "marrom" } } });
    assert.equal(created.status, 400);
    assert.match(created.body.error.message, /saiu da loja: não temos mais esse filamento/);
  });

  it("nova prévia numa cor fora de linha é recusada com um aviso claro, sem gastar com IA", async () => {
    const { ctx } = makeCtx();
    await whileWhiteRetired(async () => {
      const created = await call(ctx, "POST", "/api/previews", { json: { options: WHITE } });
      assert.equal(created.status, 400);
      assert.match(created.body.error.message, /saiu da loja: não temos mais esse filamento/);
      const ok = await call(ctx, "POST", "/api/previews", { json: { options: { ...OPTIONS, colorId: "cafe" } } });
      assert.equal(ok.status, 201, JSON.stringify(ok.body));
    });
  });

  it("prévia antiga na cor que saiu: não gera, não gera outra igual e não vira pedido; dá para gerar de novo em outra cor", async () => {
    const { ctx } = makeCtx();
    const queued = await uploadedPreview(ctx, WHITE);
    const ready = await readyPreview(ctx, { options: WHITE });
    let submitted = 0;
    const image = ctx.providers.image;
    ctx.providers.image = { ...image, async submit(...args) { submitted++; return image.submit(...args); } };

    await whileWhiteRetired(async () => {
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
  });

  it("pedido feito antes da troca continua aparecendo com o nome da cor", async () => {
    const { ctx } = makeCtx();
    const id = await readyPreview(ctx, { options: WHITE });
    const order = await call(ctx, "POST", "/api/orders", { json: { previewIds: [id], customer: CUSTOMER, consent: true } });
    assert.equal(order.status, 201, JSON.stringify(order.body));
    await whileWhiteRetired(async () => {
      const page = await call(ctx, "GET", `/api/orders/${order.body.order.code}?t=${order.body.token}`);
      assert.equal(page.status, 200, JSON.stringify(page.body));
      assert.equal(page.body.items[0].colorId, "branco");
    });
  });
});
