import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { frete } from "../../content/frete";
import {
  CUSTOMER,
  DEFAULT_USER,
  OPTIONS,
  SESSION,
  adminCookie,
  call,
  fakeJpeg,
  makeCtx,
  readyPreview,
} from "./helpers";

describe("config", () => {
  it("avisa que está em modo demonstração quando os provedores são simulados", async () => {
    const { ctx } = makeCtx();
    const res = await call(ctx, "GET", "/api/config");
    assert.equal(res.status, 200);
    assert.equal(res.body.mode, "demo");
    assert.equal(res.body.imageProvider.name, "mock");
    assert.equal(res.body.previewsPerAccount, 3);
  });

  it("recusa provedor que não existe, dizendo quais há", () => {
    assert.throws(() => makeCtx({ IMAGE_PROVIDER: "inexistente" }), /não está registrado.*mock/s);
  });

  it("não sobe em produção com os dados em memória", () => {
    assert.throws(
      () => makeCtx({ NODE_ENV: "production" }),
      /não podem ficar em memória/,
    );
  });
});

describe("prévia (foto → imagem da escultura)", () => {
  it("percorre o fluxo inteiro e entrega uma imagem pelo link assinado", async () => {
    const { ctx } = makeCtx();
    const id = await readyPreview(ctx);
    const res = await call(ctx, "GET", `/api/previews/${id}`);
    assert.equal(res.body.status, "ready");
    assert.match(res.body.imageUrl, /^\/api\/files\//);
    const file = await call(ctx, "GET", res.body.imageUrl);
    assert.equal(file.status, 200);
    assert.equal(file.headers.get("content-type"), "image/svg+xml");
    assert.match(file.headers.get("content-security-policy")!, /sandbox/);
    assert.match(await file.raw.text(), /PRÉVIA DE DEMONSTRAÇÃO/);
  });

  it("escapa o nome do pet no SVG (nada de injeção)", async () => {
    const { ctx } = makeCtx();
    const id = await readyPreview(ctx, { options: { ...OPTIONS, petName: `<script>alert(1)</script>` } });
    const res = await call(ctx, "GET", `/api/previews/${id}`);
    const svg = await (await call(ctx, "GET", res.body.imageUrl)).raw.text();
    assert.ok(!/<script>/i.test(svg));
    assert.match(svg, /&lt;script&gt;/i);
  });

  it("recusa opções que não existem no catálogo", async () => {
    const { ctx } = makeCtx();
    const res = await call(ctx, "POST", "/api/previews", {
      json: { sessionId: SESSION, options: { ...OPTIONS, sizeId: "gigante" } },
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, "invalid_input");
  });

  it("sem login não gera prévia: pede para entrar ou criar a conta", async () => {
    const { ctx } = makeCtx();
    const res = await call(ctx, "POST", "/api/previews", { anonymous: true, json: { options: OPTIONS } });
    assert.equal(res.status, 401);
    assert.equal(res.body.error.code, "login_required");
    assert.match(res.body.error.message, /login|conta/i);
  });

  it("valida a foto pelos bytes, não pelo que o navegador diz", async () => {
    const { ctx } = makeCtx();
    const created = await call(ctx, "POST", "/api/previews", { json: { sessionId: SESSION, options: OPTIONS } });
    const id = created.body.id;

    const text = await call(ctx, "PUT", `/api/previews/${id}/photo`, {
      body: new Uint8Array(4096).fill(65) as BodyInit,
      headers: { "content-type": "image/jpeg" },
    });
    assert.equal(text.status, 400);
    assert.equal(text.body.error.code, "invalid_photo");

    const tiny = await call(ctx, "PUT", `/api/previews/${id}/photo`, { body: fakeJpeg(100) as BodyInit });
    assert.equal(tiny.status, 400);

    const huge = await call(ctx, "PUT", `/api/previews/${id}/photo`, { body: fakeJpeg(6 * 1024 * 1024) as BodyInit });
    assert.equal(huge.status, 413);
  });

  it("não deixa gerar sem foto, nem enviar duas fotos", async () => {
    const { ctx } = makeCtx();
    const id = (await call(ctx, "POST", "/api/previews", { json: { sessionId: SESSION, options: OPTIONS } })).body.id;
    const early = await call(ctx, "POST", `/api/previews/${id}/start`);
    assert.equal(early.status, 409);
    assert.equal(early.body.error.code, "photo_missing");
    await call(ctx, "PUT", `/api/previews/${id}/photo`, { body: fakeJpeg() as BodyInit });
    const second = await call(ctx, "PUT", `/api/previews/${id}/photo`, { body: fakeJpeg() as BodyInit });
    assert.equal(second.status, 409);
  });

  it("a cota é da CONTA: conta a que resta, bloqueia no limite e não afeta outra conta", async () => {
    const { ctx } = makeCtx({ PREVIEWS_PER_ACCOUNT: "2" });
    const first = await call(ctx, "POST", "/api/previews", { json: { options: OPTIONS } });
    assert.equal(first.body.remaining, 1);
    const second = await call(ctx, "POST", "/api/previews", { json: { options: OPTIONS } });
    assert.equal(second.body.remaining, 0);
    const third = await call(ctx, "POST", "/api/previews", { json: { options: OPTIONS } });
    assert.equal(third.status, 403);
    assert.equal(third.body.error.code, "quota_exceeded");
    assert.match(third.body.error.message, /2 prévias/);
    assert.match(third.body.error.message, /Fale com a gente pelo e-mail aumordepata@gmail\.com/);
    // outra conta tem a sua própria cota
    const other = await call(ctx, "POST", "/api/previews", { as: "bia@exemplo.com", json: { options: OPTIONS } });
    assert.equal(other.status, 201);
  });

  it("a cota da conta não volta com o tempo (são 3 prévias no total, não por dia)", async () => {
    const { ctx, clock } = makeCtx({ PREVIEWS_PER_ACCOUNT: "1", USER_SESSION_TTL_DAYS: "400" });
    await readyPreview(ctx);
    clock.ms += 30 * 24 * 60 * 60 * 1000;
    const blocked = await call(ctx, "POST", "/api/previews", { json: { options: OPTIONS } });
    assert.equal(blocked.status, 403);
  });

  it("falha do provedor e foto recusada NÃO gastam a cota", async () => {
    const { ctx } = makeCtx({ PREVIEWS_PER_ACCOUNT: "1" });
    // falha do provedor
    const failed = (await call(ctx, "POST", "/api/previews", { json: { options: { ...OPTIONS, petName: "falhaimg" } } })).body.id;
    await call(ctx, "PUT", `/api/previews/${failed}/photo`, { body: fakeJpeg() as BodyInit });
    await call(ctx, "POST", `/api/previews/${failed}/start`);
    assert.equal((await call(ctx, "GET", `/api/previews/${failed}`)).body.status, "failed");
    const me = await call(ctx, "GET", "/api/auth/me", { as: DEFAULT_USER });
    assert.equal(me.body.quota.used, 0);
    assert.equal(me.body.quota.remaining, 1);
    // foto recusada
    const refused = (await call(ctx, "POST", "/api/previews", { json: { options: { ...OPTIONS, petName: "recusar" } } })).body.id;
    await call(ctx, "PUT", `/api/previews/${refused}/photo`, { body: fakeJpeg() as BodyInit });
    await call(ctx, "POST", `/api/previews/${refused}/start`);
    assert.equal((await call(ctx, "GET", `/api/previews/${refused}`)).body.status, "rejected");
    assert.equal((await call(ctx, "GET", "/api/auth/me", { as: DEFAULT_USER })).body.quota.remaining, 1);
    // ainda dá para gerar uma de verdade
    assert.equal((await call(ctx, "POST", "/api/previews", { json: { options: OPTIONS } })).status, 201);
  });

  it("tentar de novo uma prévia que falhou volta a contar na cota (e respeita o limite)", async () => {
    const { ctx } = makeCtx({ PREVIEWS_PER_ACCOUNT: "1" });
    const failed = (await call(ctx, "POST", "/api/previews", { json: { options: { ...OPTIONS, petName: "falhaimg" } } })).body.id;
    await call(ctx, "PUT", `/api/previews/${failed}/photo`, { body: fakeJpeg() as BodyInit });
    await call(ctx, "POST", `/api/previews/${failed}/start`);
    await call(ctx, "GET", `/api/previews/${failed}`); // falhou: não conta
    await readyPreview(ctx); // a única da cota vai para outra
    const retry = await call(ctx, "POST", `/api/previews/${failed}/start`);
    assert.equal(retry.status, 403);
    assert.equal(retry.body.error.code, "quota_exceeded");
  });

  it("uma reserva que ficou sem foto por mais de 1 hora libera a vaga", async () => {
    const { ctx, clock } = makeCtx({ PREVIEWS_PER_ACCOUNT: "1" });
    assert.equal((await call(ctx, "POST", "/api/previews", { json: { options: OPTIONS } })).status, 201);
    assert.equal((await call(ctx, "POST", "/api/previews", { json: { options: OPTIONS } })).status, 403);
    clock.ms += 61 * 60 * 1000;
    assert.equal((await call(ctx, "POST", "/api/previews", { json: { options: OPTIONS } })).status, 201);
  });

  it("aplica a cota por rede (IP), mesmo com várias contas na mesma conexão", async () => {
    const { ctx } = makeCtx({ PREVIEWS_PER_DAY_PER_IP: "2" });
    for (let i = 0; i < 2; i++) {
      const r = await call(ctx, "POST", "/api/previews", { as: `conta${i}@exemplo.com`, json: { options: OPTIONS } });
      assert.equal(r.status, 201);
    }
    const blocked = await call(ctx, "POST", "/api/previews", { as: "conta9@exemplo.com", json: { options: OPTIONS } });
    assert.equal(blocked.status, 429);
    assert.match(blocked.body.error.message, /rede/);
  });

  it("corta quando o teto diário de gasto com IA é atingido", async () => {
    const { ctx } = makeCtx({ PREVIEW_DAILY_BUDGET_CENTS: "100" });
    // simula um gasto de R$ 1,00 já feito hoje
    const other = await ctx.store.upsertProfile({ id: "conta-anterior", email: "anterior@exemplo.com" });
    const created = await ctx.store.reservePreview(
      { publicId: "gasto-anterior", userId: other.id, ipHash: "x", options: OPTIONS, imageProvider: "mock" },
      3,
    );
    await ctx.store.updatePreview(created.publicId, { imageCostCents: 100 });
    const res = await call(ctx, "POST", "/api/previews", { json: { options: OPTIONS } });
    assert.equal(res.status, 503);
    assert.equal(res.body.error.code, "budget_exceeded");
    assert.match(res.body.error.message, /Fale com a gente pelo e-mail aumordepata@gmail\.com/);
  });

  it("falha do provedor: avisa e permite tentar de novo", async () => {
    const { ctx } = makeCtx();
    const id = (
      await call(ctx, "POST", "/api/previews", { json: { sessionId: SESSION, options: { ...OPTIONS, petName: "falhaimg" } } })
    ).body.id;
    await call(ctx, "PUT", `/api/previews/${id}/photo`, { body: fakeJpeg() as BodyInit });
    await call(ctx, "POST", `/api/previews/${id}/start`);
    const polled = await call(ctx, "GET", `/api/previews/${id}`);
    assert.equal(polled.body.status, "failed");
    assert.equal(polled.body.errorCode, "provider_error");
    const retry = await call(ctx, "POST", `/api/previews/${id}/start`);
    assert.equal(retry.status, 200);
    assert.equal(retry.body.status, "generating");
  });

  it("foto recusada: NÃO permite repetir com a mesma foto", async () => {
    const { ctx } = makeCtx();
    const id = (
      await call(ctx, "POST", "/api/previews", { json: { sessionId: SESSION, options: { ...OPTIONS, petName: "recusar" } } })
    ).body.id;
    await call(ctx, "PUT", `/api/previews/${id}/photo`, { body: fakeJpeg() as BodyInit });
    await call(ctx, "POST", `/api/previews/${id}/start`);
    const polled = await call(ctx, "GET", `/api/previews/${id}`);
    assert.equal(polled.body.status, "rejected");
    const retry = await call(ctx, "POST", `/api/previews/${id}/start`);
    assert.equal(retry.status, 409);
  });

  it("desiste de uma geração que demora demais", async () => {
    const { ctx, clock } = makeCtx({ MOCK_DELAY_MS: "999999999", GENERATION_TIMEOUT_MS: "60000" });
    const id = (await call(ctx, "POST", "/api/previews", { json: { sessionId: SESSION, options: OPTIONS } })).body.id;
    await call(ctx, "PUT", `/api/previews/${id}/photo`, { body: fakeJpeg() as BodyInit });
    await call(ctx, "POST", `/api/previews/${id}/start`);
    assert.equal((await call(ctx, "GET", `/api/previews/${id}`)).body.status, "generating");
    clock.ms += 61_000;
    const late = await call(ctx, "GET", `/api/previews/${id}`);
    assert.equal(late.body.status, "failed");
    assert.equal(late.body.errorCode, "timeout");
  });

  it("gera outra com a mesma foto e outras opções, sem novo upload", async () => {
    const { ctx } = makeCtx();
    const id = await readyPreview(ctx);
    const again = await call(ctx, "POST", `/api/previews/${id}/regenerate`, {
      json: { sessionId: SESSION, options: { ...OPTIONS, colorId: "cafe" } },
    });
    assert.equal(again.status, 201);
    assert.notEqual(again.body.id, id);
    assert.equal(again.body.status, "generating");
    assert.equal(again.body.options.colorId, "cafe");
    assert.equal(again.body.remaining, 1); // 3 por dia: já usou 2
    const polled = await call(ctx, "GET", `/api/previews/${again.body.id}`);
    assert.equal(polled.body.status, "ready");
  });

  it("outra conta não vê, não gera nem regera a prévia de alguém (404, como se não existisse)", async () => {
    const { ctx } = makeCtx();
    const id = await readyPreview(ctx);
    const intruso = { as: "intruso@exemplo.com" };
    assert.equal((await call(ctx, "GET", `/api/previews/${id}`, intruso)).status, 404);
    assert.equal((await call(ctx, "POST", `/api/previews/${id}/start`, intruso)).status, 404);
    assert.equal((await call(ctx, "PUT", `/api/previews/${id}/photo`, { ...intruso, body: fakeJpeg() as BodyInit })).status, 404);
    assert.equal((await call(ctx, "POST", `/api/previews/${id}/regenerate`, { ...intruso, json: {} })).status, 404);
  });
});

describe("pedido", () => {
  it("cria o pedido, devolve código e token, e o recalcula no servidor", async () => {
    const { ctx } = makeCtx();
    const preview = await readyPreview(ctx);
    const res = await call(ctx, "POST", "/api/orders", {
      json: {
        sessionId: SESSION,
        previewIds: [preview],
        customer: CUSTOMER,
        consent: true,
        // o navegador tenta mandar um preço: deve ser ignorado
        estimateCents: 1,
        items: [{ unitCents: 1 }],
      },
    });
    assert.equal(res.status, 201);
    assert.match(res.body.order.code, /^CP-[A-HJ-NP-Z2-9]{6}$/);
    assert.ok(res.body.token.length >= 30);
    // o preço vem do catálogo (Média = R$ 240,00) e o frete da tabela pelo CEP (Indaiatuba), não do que o navegador mandou
    const local = frete.zones.find((z) => z.id === "local")!.priceCents;
    assert.deepEqual(res.body.order.shipping, { zoneId: "local", label: "Indaiatuba", cents: local });
    assert.equal(res.body.order.estimateCents, 19900 + local);
    assert.equal(res.body.order.items[0].unitCents, 19900);
    assert.equal(res.body.order.status, "new");
    assert.equal(res.body.order.items[0].poseId, "sentado");
    assert.equal(res.body.order.items[0].petName, "Thor");
  });

  it("exige o aceite da política de privacidade e um nome", async () => {
    const { ctx } = makeCtx();
    const preview = await readyPreview(ctx);
    const noConsent = await call(ctx, "POST", "/api/orders", {
      json: { sessionId: SESSION, previewIds: [preview], customer: CUSTOMER },
    });
    assert.equal(noConsent.status, 400);
    assert.equal(noConsent.body.error.code, "consent_required");
    const noName = await call(ctx, "POST", "/api/orders", {
      json: { sessionId: SESSION, previewIds: [preview], customer: { phone: "" }, consent: true },
    });
    assert.equal(noName.status, 400);
  });

  it("valida o telefone quando informado", async () => {
    const { ctx } = makeCtx();
    const preview = await readyPreview(ctx);
    const res = await call(ctx, "POST", "/api/orders", {
      json: { sessionId: SESSION, previewIds: [preview], customer: { name: "Ana", phone: "123" }, consent: true },
    });
    assert.equal(res.status, 400);
  });

  it("recusa carrinho vazio, prévia de outra sessão e prévia ainda não pronta", async () => {
    const { ctx } = makeCtx();
    const empty = await call(ctx, "POST", "/api/orders", {
      json: { sessionId: SESSION, previewIds: [], customer: CUSTOMER, consent: true },
    });
    assert.equal(empty.status, 400);

    const preview = await readyPreview(ctx);
    const stolen = await call(ctx, "POST", "/api/orders", {
      as: "intruso@exemplo.com",
      json: { previewIds: [preview], customer: CUSTOMER, consent: true },
    });
    assert.equal(stolen.status, 404);

    const pending = (await call(ctx, "POST", "/api/previews", { json: { sessionId: SESSION, options: OPTIONS } })).body.id;
    const notReady = await call(ctx, "POST", "/api/orders", {
      json: { sessionId: SESSION, previewIds: [pending], customer: CUSTOMER, consent: true },
    });
    assert.equal(notReady.status, 409);
    assert.equal(notReady.body.error.code, "preview_not_ready");
  });

  it("uma prévia só vale em um pedido", async () => {
    const { ctx } = makeCtx();
    const preview = await readyPreview(ctx);
    const body = { sessionId: SESSION, previewIds: [preview], customer: CUSTOMER, consent: true };
    assert.equal((await call(ctx, "POST", "/api/orders", { json: body })).status, 201);
    const again = await call(ctx, "POST", "/api/orders", { json: body });
    assert.equal(again.status, 409);
    assert.equal(again.body.error.code, "preview_used");
  });

  it("o cliente acompanha com o token e não vê dados internos", async () => {
    const { ctx } = makeCtx();
    const preview = await readyPreview(ctx);
    const created = await call(ctx, "POST", "/api/orders", {
      json: { sessionId: SESSION, previewIds: [preview], customer: CUSTOMER, consent: true },
    });
    const { code } = created.body.order;
    const token = created.body.token;

    const ok = await call(ctx, "GET", `/api/orders/${code}?t=${token}`);
    assert.equal(ok.status, 200);
    assert.equal(ok.body.code, code);
    assert.equal(ok.body.customerName, "Maria Souza");
    assert.ok(!("customerPhone" in ok.body));
    assert.ok(!("adminNotes" in ok.body));
    assert.ok(ok.body.items[0].imageUrl);

    // minúsculas funcionam; token errado, ausente ou código inexistente: mesma resposta 404
    assert.equal((await call(ctx, "GET", `/api/orders/${code.toLowerCase()}?t=${token}`)).status, 200);
    assert.equal((await call(ctx, "GET", `/api/orders/${code}?t=errado`)).status, 404);
    assert.equal((await call(ctx, "GET", `/api/orders/${code}`)).status, 404);
    assert.equal((await call(ctx, "GET", `/api/orders/CP-AAAAAA?t=${token}`)).status, 404);
  });
});

describe("painel do dono", () => {
  const makeOrder = async (ctx: Parameters<typeof call>[0]) => {
    const preview = await readyPreview(ctx);
    const res = await call(ctx, "POST", "/api/orders", {
      json: { sessionId: SESSION, previewIds: [preview], customer: CUSTOMER, consent: true },
    });
    return { code: res.body.order.code as string, token: res.body.token as string };
  };

  it("o painel é invisível para quem não é o dono: 404 igual ao de uma rota que não existe", async () => {
    const { ctx } = makeCtx();
    const nothing = await call(ctx, "GET", "/api/rota-que-nao-existe", { anonymous: true });
    const customer = { as: "cliente@exemplo.com" };
    for (const [method, path] of [
      ["GET", "/api/admin/orders"],
      ["GET", "/api/admin/stats"],
      ["GET", "/api/admin/users"],
      ["GET", "/api/admin/orders/qualquer-id"],
      ["PATCH", "/api/admin/orders/qualquer-id"],
      ["PATCH", "/api/admin/users/qualquer-id"],
      ["POST", "/api/admin/orders/x/items/y/model"],
      ["DELETE", "/api/admin/orders/x"], // método que nem existe: também 404, não 405
      ["GET", "/api/admin"],
      ["GET", "/api/admin/login"], // o login do painel deixou de existir
    ]) {
      const body = method === "GET" ? undefined : {};
      const visitor = await call(ctx, method, path, { anonymous: true, json: body });
      const client = await call(ctx, method, path, { ...customer, json: body });
      for (const res of [visitor, client]) {
        assert.equal(res.status, 404, `${method} ${path}`);
        assert.deepEqual(res.body, nothing.body, `${method} ${path}`);
      }
    }
  });

  it("o dono entra pelo login normal: a conta com e-mail em ADMIN_EMAILS acessa o painel", async () => {
    const { ctx } = makeCtx({ ADMIN_EMAILS: "Dono@Exemplo.com, outro@exemplo.com" });
    // maiúsculas e minúsculas não importam, e dá para ter mais de um e-mail
    const owner = await call(ctx, "GET", "/api/admin/stats", { as: "dono@exemplo.com" });
    assert.equal(owner.status, 200);
    assert.equal((await call(ctx, "GET", "/api/admin/stats", { as: "outro@exemplo.com" })).status, 200);
    assert.equal((await call(ctx, "GET", "/api/admin/stats", { as: "cliente@exemplo.com" })).status, 404);
  });

  it("só a conta do dono recebe isAdmin em /api/auth/me (para os outros a chave nem existe)", async () => {
    const { ctx } = makeCtx();
    const owner = await call(ctx, "GET", "/api/auth/me", { as: "dono@exemplo.com" });
    assert.equal(owner.body.user.isAdmin, true);
    const client = await call(ctx, "GET", "/api/auth/me", { as: "cliente@exemplo.com" });
    assert.ok(client.body.user);
    assert.ok(!("isAdmin" in client.body.user));
    const visitor = await call(ctx, "GET", "/api/auth/me", { anonymous: true });
    assert.equal(visitor.body.user, null);
  });

  it("sem ADMIN_EMAILS o painel fica desligado, até para quem tem conta", async () => {
    const { ctx } = makeCtx({ ADMIN_EMAILS: "" });
    assert.equal((await call(ctx, "GET", "/api/admin/stats", { as: "dono@exemplo.com" })).status, 404);
    assert.ok(!("isAdmin" in (await call(ctx, "GET", "/api/auth/me", { as: "dono@exemplo.com" })).body.user));
  });

  it("sair ou perder a sessão tira o acesso ao painel na hora", async () => {
    const { ctx, clock } = makeCtx();
    const cookie = await adminCookie(ctx);
    assert.equal((await call(ctx, "GET", "/api/admin/stats", { cookie })).status, 200);
    await call(ctx, "POST", "/api/auth/logout", { cookie, json: {} });
    assert.equal((await call(ctx, "GET", "/api/admin/stats", { cookie })).status, 404);

    // e o cookie adulterado ou vencido também não vale
    const fresh = await call(ctx, "POST", "/api/auth/login", {
      anonymous: true,
      json: { email: "dono@exemplo.com", password: "uma-senha-boa-2026" },
    });
    const good = fresh.headers.get("set-cookie")!.split(";")[0];
    assert.equal((await call(ctx, "GET", "/api/admin/stats", { cookie: good + "x" })).status, 404);
    clock.ms += 31 * 24 * 3600 * 1000;
    assert.equal((await call(ctx, "GET", "/api/admin/stats", { cookie: good })).status, 404);
  });

  it("recusa mudanças vindas de outro site (CSRF) mesmo com cookie do dono", async () => {
    const { ctx } = makeCtx();
    const cookie = await adminCookie(ctx);
    const res = await call(ctx, "PATCH", "/api/admin/orders/qualquer-id", {
      cookie,
      json: { status: "confirmed" },
      headers: { origin: "https://site-malicioso.example" },
    });
    assert.equal(res.status, 403);
    const same = await call(ctx, "PATCH", "/api/admin/orders/qualquer-id", {
      cookie,
      json: { status: "confirmed" },
      headers: { origin: "http://localhost:8888" },
    });
    assert.equal(same.status, 404); // passou pela checagem de origem; o pedido é que não existe
  });

  it("lista, filtra, busca e conta os pedidos", async () => {
    const { ctx } = makeCtx();
    const cookie = await adminCookie(ctx);
    await makeOrder(ctx);
    const second = await makeOrder(ctx);

    const list = await call(ctx, "GET", "/api/admin/orders", { cookie });
    assert.equal(list.body.total, 2);
    assert.equal(list.body.orders[0].itemCount, 1);
    assert.ok(list.body.orders[0].thumbUrl);

    const byCode = await call(ctx, "GET", `/api/admin/orders?q=${second.code}`, { cookie });
    assert.equal(byCode.body.total, 1);
    const byName = await call(ctx, "GET", "/api/admin/orders?q=souza", { cookie });
    assert.equal(byName.body.total, 2);
    const none = await call(ctx, "GET", "/api/admin/orders?q=ninguem", { cookie });
    assert.equal(none.body.total, 0);
    assert.equal((await call(ctx, "GET", "/api/admin/orders?status=bogus", { cookie })).status, 400);

    const stats = await call(ctx, "GET", "/api/admin/stats", { cookie });
    assert.equal(stats.body.byStatus.new, 2);
    assert.equal(stats.body.total, 2);
  });

  it("detalhe do pedido traz telefone, foto original e anotações (só para o dono)", async () => {
    const { ctx } = makeCtx();
    const cookie = await adminCookie(ctx);
    await makeOrder(ctx);
    const id = (await call(ctx, "GET", "/api/admin/orders", { cookie })).body.orders[0].id;
    const res = await call(ctx, "GET", `/api/admin/orders/${id}`, { cookie });
    assert.equal(res.body.customerPhone, "19999991234");
    assert.equal(res.body.notes, "Presente");
    assert.ok(res.body.items[0].photoUrl);
    assert.ok(res.body.items[0].imageUrl);
    assert.equal(res.body.items[0].model.status, "none");
  });

  it("muda o status só por transições permitidas e registra a linha do tempo", async () => {
    const { ctx } = makeCtx();
    const cookie = await adminCookie(ctx);
    const { code, token } = await makeOrder(ctx);
    const id = (await call(ctx, "GET", "/api/admin/orders", { cookie })).body.orders[0].id;

    const skip = await call(ctx, "PATCH", `/api/admin/orders/${id}`, { cookie, json: { status: "delivered" } });
    assert.equal(skip.status, 409);
    assert.equal(skip.body.error.code, "invalid_transition");

    const confirmed = await call(ctx, "PATCH", `/api/admin/orders/${id}`, {
      cookie,
      json: { status: "confirmed", note: "Pix recebido", adminNotes: "Cliente prefere entrega aos sábados" },
    });
    assert.equal(confirmed.status, 200);
    assert.equal(confirmed.body.status, "confirmed");
    assert.equal(confirmed.body.adminNotes, "Cliente prefere entrega aos sábados");

    for (const status of ["in_production", "ready", "delivered"]) {
      assert.equal((await call(ctx, "PATCH", `/api/admin/orders/${id}`, { cookie, json: { status } })).status, 200);
    }
    // entregue é final
    assert.equal((await call(ctx, "PATCH", `/api/admin/orders/${id}`, { cookie, json: { status: "canceled" } })).status, 409);

    const customer = await call(ctx, "GET", `/api/orders/${code}?t=${token}`);
    assert.deepEqual(
      customer.body.timeline.map((e: { status: string }) => e.status),
      ["new", "confirmed", "in_production", "ready", "delivered"],
    );
    assert.equal(customer.body.timeline[1].note, "Pix recebido");
    assert.ok(!("adminNotes" in customer.body));
  });

  it("cancelado pode ser reaberto", async () => {
    const { ctx } = makeCtx();
    const cookie = await adminCookie(ctx);
    await makeOrder(ctx);
    const id = (await call(ctx, "GET", "/api/admin/orders", { cookie })).body.orders[0].id;
    await call(ctx, "PATCH", `/api/admin/orders/${id}`, { cookie, json: { status: "canceled" } });
    const reopened = await call(ctx, "PATCH", `/api/admin/orders/${id}`, { cookie, json: { status: "new" } });
    assert.equal(reopened.body.status, "new");
  });

  it("gera o arquivo 3D sob demanda e entrega o STL para baixar", async () => {
    const { ctx } = makeCtx();
    const cookie = await adminCookie(ctx);
    const { code, token } = await makeOrder(ctx);
    const order = (await call(ctx, "GET", "/api/admin/orders", { cookie })).body.orders[0];
    const detail = (await call(ctx, "GET", `/api/admin/orders/${order.id}`, { cookie })).body;
    const itemId = detail.items[0].id;
    const base = `/api/admin/orders/${order.id}/items/${itemId}/model`;

    const started = await call(ctx, "POST", base, { cookie, json: {} });
    assert.equal(started.status, 202);
    assert.equal(started.body.status, "processing");
    // pedir de novo enquanto processa não duplica o trabalho
    assert.equal((await call(ctx, "POST", base, { cookie, json: {} })).body.status, "processing");

    const done = await call(ctx, "GET", base, { cookie });
    assert.equal(done.body.status, "ready");
    assert.match(done.body.stlUrl, /^\/api\/files\//);

    const stl = await call(ctx, "GET", done.body.stlUrl);
    assert.equal(stl.status, 200);
    assert.match(stl.headers.get("content-disposition")!, new RegExp(`attachment; filename="${code}-Thor\\.stl"`));
    // STL binário com o nome do pet gravado na frente da base
    const bytes = new Uint8Array(await stl.raw.arrayBuffer());
    const head = new TextDecoder("latin1").decode(bytes.subarray(0, 80));
    assert.ok(head.startsWith("AUmor de Patas"));
    assert.match(head, /escultura=\d+/);
    assert.equal(bytes.byteLength, 84 + new DataView(bytes.buffer).getUint32(80, true) * 50);
    assert.deepEqual(
      { text: done.body.name.text, state: done.body.name.state, side: done.body.name.side },
      { text: "THOR", state: "gravado", side: "frente" },
    );
    assert.ok(done.body.name.letterMm >= 3);
    assert.equal(done.body.glbUrl, undefined);

    // o custo e o andamento aparecem no detalhe; o cliente NÃO vê notas internas
    const after = (await call(ctx, "GET", `/api/admin/orders/${order.id}`, { cookie })).body;
    assert.equal(after.items[0].model.status, "ready");
    assert.ok(after.timeline.some((e: { note?: string }) => e.note?.startsWith("[interno]")));
    const customer = await call(ctx, "GET", `/api/orders/${code}?t=${token}`);
    assert.ok(customer.body.timeline.every((e: { note?: string }) => !e.note?.startsWith("[interno]")));
  });

  it("falha na geração do arquivo 3D aparece e permite tentar de novo", async () => {
    const { ctx } = makeCtx();
    const cookie = await adminCookie(ctx);
    const preview = await readyPreview(ctx, { options: { ...OPTIONS, petName: "falha3d" } });
    await call(ctx, "POST", "/api/orders", {
      json: { sessionId: SESSION, previewIds: [preview], customer: CUSTOMER, consent: true },
    });
    const order = (await call(ctx, "GET", "/api/admin/orders", { cookie })).body.orders[0];
    const itemId = (await call(ctx, "GET", `/api/admin/orders/${order.id}`, { cookie })).body.items[0].id;
    const base = `/api/admin/orders/${order.id}/items/${itemId}/model`;
    await call(ctx, "POST", base, { cookie, json: {} });
    const failed = await call(ctx, "GET", base, { cookie });
    assert.equal(failed.body.status, "failed");
    assert.match(failed.body.errorMessage, /Falha simulada/);
    const retry = await call(ctx, "POST", base, { cookie, json: {} });
    assert.equal(retry.body.status, "processing");
  });

  it("MODEL_AUTO=order gera o arquivo 3D assim que o pedido chega", async () => {
    const { ctx } = makeCtx({ MODEL_AUTO: "order" });
    const cookie = await adminCookie(ctx);
    await makeOrder(ctx);
    const order = (await call(ctx, "GET", "/api/admin/orders", { cookie })).body.orders[0];
    const detail = (await call(ctx, "GET", `/api/admin/orders/${order.id}`, { cookie })).body;
    assert.equal(detail.items[0].model.status, "processing");
  });

  it("MODEL_AUTO=confirmed gera o arquivo 3D ao confirmar", async () => {
    const { ctx } = makeCtx({ MODEL_AUTO: "confirmed" });
    const cookie = await adminCookie(ctx);
    await makeOrder(ctx);
    const order = (await call(ctx, "GET", "/api/admin/orders", { cookie })).body.orders[0];
    assert.equal((await call(ctx, "GET", `/api/admin/orders/${order.id}`, { cookie })).body.items[0].model.status, "none");
    await call(ctx, "PATCH", `/api/admin/orders/${order.id}`, { cookie, json: { status: "confirmed" } });
    assert.equal((await call(ctx, "GET", `/api/admin/orders/${order.id}`, { cookie })).body.items[0].model.status, "processing");
  });
});

describe("HTTP", () => {
  it("404 para rota desconhecida, 405 para método errado, JSON inválido 400", async () => {
    const { ctx } = makeCtx();
    assert.equal((await call(ctx, "GET", "/api/nao-existe")).status, 404);
    assert.equal((await call(ctx, "DELETE", "/api/config")).status, 405);
    const bad = await call(ctx, "POST", "/api/previews", { body: "{ não é json", headers: { "content-type": "application/json" } });
    assert.equal(bad.status, 400);
    assert.equal(bad.body.error.code, "invalid_json");
  });

  it("HEAD funciona como GET, sem corpo", async () => {
    const { ctx } = makeCtx();
    const head = await call(ctx, "HEAD", "/api/config");
    assert.equal(head.status, 200);
    assert.equal(await head.raw.text(), "");
    assert.equal((await call(ctx, "HEAD", "/api/previews")).status, 405); // rota só de POST
  });

  it("todas as respostas saem sem cache e com nosniff", async () => {
    const { ctx } = makeCtx();
    const res = await call(ctx, "GET", "/api/config");
    assert.equal(res.headers.get("cache-control"), "no-store");
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  });

  it("CORS só para origens liberadas (desenvolvimento)", async () => {
    const { ctx } = makeCtx({ ALLOWED_ORIGINS: "http://localhost:3000" });
    const allowed = await call(ctx, "GET", "/api/config", { headers: { origin: "http://localhost:3000" } });
    assert.equal(allowed.headers.get("access-control-allow-origin"), "http://localhost:3000");
    assert.equal(allowed.headers.get("access-control-allow-credentials"), "true");
    const denied = await call(ctx, "GET", "/api/config", { headers: { origin: "https://outro.example" } });
    assert.equal(denied.headers.get("access-control-allow-origin"), null);
  });

  it("link de arquivo adulterado ou expirado não abre", async () => {
    const { ctx } = makeCtx();
    const id = await readyPreview(ctx);
    const url = (await call(ctx, "GET", `/api/previews/${id}`)).body.imageUrl as string;
    assert.equal((await call(ctx, "GET", url)).status, 200);
    assert.equal((await call(ctx, "GET", `${url}x`)).status, 404);
    assert.equal((await call(ctx, "GET", "/api/files/lixo.lixo")).status, 404);
  });
});
