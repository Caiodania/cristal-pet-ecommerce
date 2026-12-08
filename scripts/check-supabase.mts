// Primeira ligação com o Supabase: roda o fluxo da loja contra o SEU projeto e
// diz o que funciona e o que não. Use depois de aplicar as migrations e criar o
// projeto (docs/backend.md, "Ligar o Supabase").
//
//   SUPABASE_URL=https://xxxx.supabase.co SUPABASE_SERVICE_KEY=... SUPABASE_ANON_KEY=... npm run check:supabase
//
// O que faz: cria duas contas de teste (já confirmadas, pela API de administração
// do Supabase Auth): uma de CLIENTE e uma de DONO (o e-mail do dono vai em
// ADMIN_EMAILS só para este teste). Entra por /api/auth/login, gera uma prévia
// (foto de teste e IA simulada), cria um pedido com endereço de entrega, confere
// que o painel responde ao dono e dá 404 ao cliente, lê o pedido de volta pelo
// painel, gera o arquivo 3D (simulado) e BAIXA o arquivo pelo link assinado do
// Storage. Também prova a
// COTA DE PRÉVIAS no banco real: 8 pedidos ao mesmo tempo, só 3 passam. No fim
// apaga tudo o que criou (conta, pedido, prévias, arquivos). Não usa nenhuma IA
// paga e não manda e-mail.
//
// O código do armazenamento Supabase (server/store/supabase.ts,
// server/storage/index.ts) e do login (server/accounts/supabase.ts) foi escrito
// conforme as migrations e a API do Supabase Auth, mas só este script prova que
// funciona de verdade com o banco real.

import { createClient } from "@supabase/supabase-js";
import { catalog } from "../content/estatua";
import { createContext } from "../server/context";
import type { MockPaymentProvider } from "../server/payments/mock";
import { handle } from "../server/router";

try {
  process.loadEnvFile(".env.local");
} catch {
  /* sem .env.local */
}

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_KEY;
const anon = process.env.SUPABASE_ANON_KEY;
if (!url || !key || !anon) {
  console.error("Defina SUPABASE_URL, SUPABASE_SERVICE_KEY e SUPABASE_ANON_KEY (veja .env.example).");
  process.exit(2);
}

const random = () => Math.random().toString(36).slice(2, 10);
const email = `check-supabase-${random()}@example.com`;
const ownerEmail = `check-supabase-dono-${random()}@example.com`;

const ctx = createContext({
  ...process.env,
  STORE: "supabase",
  FILES: "supabase",
  AUTH_PROVIDER: "supabase",
  IMAGE_PROVIDER: "mock",
  MODEL_PROVIDER: "mock",
  // pagamento simulado: este teste nunca fala com o Mercado Pago
  PAYMENT_PROVIDER: "mock",
  MOCK_DELAY_MS: "0",
  ADMIN_EMAILS: ownerEmail,
  ADMIN_SESSION_SECRET: "check-supabase-" + Math.random().toString(36).slice(2),
  NODE_ENV: "development",
  PREVIEWS_PER_ACCOUNT: "3",
  PREVIEWS_PER_DAY_PER_IP: "100",
});

let failures = 0;
const step = (name: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "OK   " : "FALHA"} ${name}${detail && !ok ? `  → ${detail}` : ""}`);
  if (!ok) failures += 1;
};

const call = async (method: string, path: string, init: { json?: unknown; body?: Uint8Array; cookie?: string } = {}) => {
  const headers = new Headers({ "x-nf-client-connection-ip": "203.0.113.99" });
  if (init.cookie) headers.set("cookie", init.cookie);
  let body: BodyInit | undefined;
  if (init.json !== undefined) {
    headers.set("content-type", "application/json");
    body = JSON.stringify(init.json);
  } else if (init.body) body = init.body as BodyInit;
  const res = await handle(new Request(`http://localhost:8888${path}`, { method, headers, body }), ctx);
  const text = await res.text();
  let data: any = text; // eslint-disable-line @typescript-eslint/no-explicit-any
  try {
    data = JSON.parse(text);
  } catch {
    /* não é JSON */
  }
  return { status: res.status, data, headers: res.headers };
};

const password = "Check-" + Math.random().toString(36).slice(2, 12) + "9";
const options = { sizeId: "media", poseId: "sentado", colorId: "bege", petName: "Teste" };
const db = createClient(url, key, { auth: { persistSession: false } });
const created = { orderCode: "", voucherOrderCode: "", ownerOrderCode: "", voucherId: "", batchIds: [] as string[], previewIds: [] as string[], paths: [] as string[], userId: "", ownerId: "" };
const address = {
  cep: "13330-000",
  street: "Rua México",
  number: "311",
  complement: "casa 2",
  neighborhood: "Centro",
  city: "Indaiatuba",
  state: "SP",
};

try {
  // 0. conta de teste: criada já confirmada (a confirmação por e-mail é do Supabase; aqui só importa o resto)
  const made = await db.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name: "Teste Automático" } });
  step("auth: cria a conta de teste (API de administração)", !made.error, made.error?.message);
  created.userId = made.data.user?.id ?? "";
  const madeOwner = await db.auth.admin.createUser({ email: ownerEmail, password, email_confirm: true, user_metadata: { name: "Dono de Teste" } });
  step("auth: cria a conta de teste do DONO", !madeOwner.error, madeOwner.error?.message);
  created.ownerId = madeOwner.data.user?.id ?? "";

  const profile = await db.from("profiles").select().eq("id", created.userId).maybeSingle();
  step("banco: o gatilho do Auth criou o perfil com o nome", profile.data?.email === email && profile.data?.name === "Teste Automático", JSON.stringify(profile));

  // 1. login pela NOSSA API (Supabase Auth confere a senha; a sessão é nossa)
  const wrong = await call("POST", "/api/auth/login", { json: { email, password: "senha-errada-123" } });
  step("login: senha errada é recusada (401, sem cookie)", wrong.status === 401 && !wrong.headers.get("set-cookie"), `status ${wrong.status} ${JSON.stringify(wrong.data)}`);
  const login = await call("POST", "/api/auth/login", { json: { email, password } });
  step("login: e-mail e senha certos entram e devolvem o cookie", login.status === 200 && /^cp_user=/.test(login.headers.get("set-cookie") ?? ""), `status ${login.status} ${JSON.stringify(login.data)}`);
  const cookie = (login.headers.get("set-cookie") ?? "").split(";")[0];
  const me = await call("GET", "/api/auth/me", { cookie });
  step("sessão: /api/auth/me reconhece a conta e a cota (3)", me.data.user?.email === email && me.data.quota?.limit === 3, JSON.stringify(me.data));
  const anonymous = await call("POST", "/api/previews", { json: { options } });
  step("sem login não gera prévia (401 login_required)", anonymous.status === 401 && anonymous.data.error?.code === "login_required");

  // 2. banco: criar prévia (reserva da cota, função reserve_preview)
  const preview = await call("POST", "/api/previews", { cookie, json: { options } });
  step("banco: reserva a prévia da cota (função reserve_preview)", preview.status === 201 && preview.data.remaining === 2, JSON.stringify(preview.data));
  const id = preview.data.id as string;
  created.previewIds.push(id);

  // 3. storage: enviar a foto
  const jpeg = new Uint8Array(4096);
  jpeg.set([0xff, 0xd8, 0xff]);
  const up = await call("PUT", `/api/previews/${id}/photo`, { cookie, body: jpeg });
  step("storage: grava a foto no bucket", up.status === 200, JSON.stringify(up.data));

  // 4. gerar e ler de volta
  const started = await call("POST", `/api/previews/${id}/start`, { cookie });
  step("IA de imagem (simulada): inicia", started.status === 200, JSON.stringify(started.data));
  const done = await call("GET", `/api/previews/${id}`, { cookie });
  step("a prévia fica pronta e a imagem é gravada no storage", done.data.status === "ready" && !!done.data.imageUrl, JSON.stringify(done.data));
  if (done.data.imageUrl) {
    const image = await fetch(done.data.imageUrl);
    step("o link assinado do storage abre a imagem", image.ok && (image.headers.get("content-type") ?? "").includes("svg"), `status ${image.status}`);
  }

  // 5. COTA no banco real: 8 pedidos ao mesmo tempo, só 2 passam (já usou 1 de 3)
  const burst = await Promise.all(Array.from({ length: 8 }, () => call("POST", "/api/previews", { cookie, json: { options } })));
  const okIds = burst.filter((r) => r.status === 201).map((r) => r.data.id as string);
  created.previewIds.push(...okIds);
  step(
    "cota: 8 pedidos ao mesmo tempo, só 2 passam (a trava da conta em reserve_preview funciona)",
    okIds.length === 2 && burst.filter((r) => r.status === 403).length === 6,
    burst.map((r) => r.status).join(","),
  );
  const exhausted = await call("GET", "/api/auth/me", { cookie });
  step("cota: a conta aparece com 3 de 3 usadas", exhausted.data.quota?.used === 3 && exhausted.data.quota?.remaining === 0, JSON.stringify(exhausted.data.quota));

  // 6. pedido (função create_order, atômica, com a conta)
  const order = await call("POST", "/api/orders", {
    cookie,
    json: {
      previewIds: [id],
      customer: { name: "Teste Automático", phone: "19999991234", delivery: "entrega", address },
      consent: true,
    },
  });
  step("banco: cria o pedido com o endereço de entrega (função create_order)", order.status === 201, JSON.stringify(order.data));
  created.orderCode = order.data.order?.code ?? "";
  const again = await call("POST", "/api/orders", {
    cookie,
    json: { previewIds: [id], customer: { name: "Teste Automático", phone: "19999991234", delivery: "retirada" }, consent: true },
  });
  step("banco: a mesma prévia em outro pedido é recusada (unique)", again.status === 409, `status ${again.status}`);
  const lookup = await call("GET", `/api/orders/${created.orderCode}?t=${order.data.token}`);
  step("banco: o cliente lê o pedido com o token", lookup.status === 200 && lookup.data.items?.length === 1, JSON.stringify(lookup.data).slice(0, 200));
  // o frete é guardado dentro do JSON do endereço (sem migration): tem de voltar inteiro
  const itemsCents = (lookup.data.items ?? []).reduce((sum: number, i: { unitCents?: number }) => sum + (i.unitCents ?? 0), 0);
  step(
    "banco: o frete do CEP volta gravado e está somado no total",
    lookup.data.shipping?.zoneId === "local" && lookup.data.shipping?.cents > 0 && lookup.data.estimateCents === itemsCents - (lookup.data.discountCents ?? 0) + lookup.data.shipping?.cents,
    JSON.stringify({ shipping: lookup.data.shipping, estimateCents: lookup.data.estimateCents, itemsCents }),
  );
  const mine = await call("GET", "/api/me/orders", { cookie });
  step("conta: 'meus pedidos' lista o pedido da conta", mine.status === 200 && mine.data.orders?.[0]?.code === created.orderCode, JSON.stringify(mine.data).slice(0, 200));

  // 7. painel (só o dono entra: o cliente recebe 404, como se a rota não existisse)
  const hidden = await call("GET", "/api/admin/stats", { cookie });
  const noLogin = await call("GET", "/api/admin/stats");
  step("painel: cliente e visitante recebem 404 (o painel não existe para eles)", hidden.status === 404 && noLogin.status === 404, `${hidden.status}/${noLogin.status}`);
  const ownerLogin = await call("POST", "/api/auth/login", { json: { email: ownerEmail, password } });
  const admin = (ownerLogin.headers.get("set-cookie") ?? "").split(";")[0];
  const ownerMe = await call("GET", "/api/auth/me", { cookie: admin });
  step("painel: a conta do dono entra pelo login normal e recebe isAdmin", ownerLogin.status === 200 && ownerMe.data.user?.isAdmin === true, JSON.stringify(ownerMe.data));
  const customerMe = await call("GET", "/api/auth/me", { cookie });
  step("painel: a conta do cliente NÃO recebe isAdmin", customerMe.data.user && !("isAdmin" in customerMe.data.user));
  const list = await call("GET", `/api/admin/orders?q=${created.orderCode}`, { cookie: admin });
  step("painel: lista e busca o pedido", list.status === 200 && list.data.total === 1, JSON.stringify(list.data).slice(0, 200));
  const orderId = list.data.orders?.[0]?.id as string;
  step("painel: a lista mostra a cidade e o modo de entrega", list.data.orders?.[0]?.cityState === "Indaiatuba - SP" && list.data.orders?.[0]?.deliveryMethod === "entrega", JSON.stringify(list.data.orders?.[0]));
  const detail = await call("GET", `/api/admin/orders/${orderId}`, { cookie: admin });
  step(
    "painel: o pedido traz o endereço completo, o WhatsApp e as fotos para baixar",
    detail.data.address?.street === "Rua México" && detail.data.address?.cep === "13330000" && !("frete" in (detail.data.address ?? {})) && detail.data.customerPhone === "19999991234" && !!detail.data.items?.[0]?.photoDownloadUrl,
    JSON.stringify(detail.data).slice(0, 300),
  );
  if (detail.data.items?.[0]?.photoDownloadUrl) {
    const photoFile = await fetch(detail.data.items[0].photoDownloadUrl);
    step("storage: o link de download da foto original baixa o arquivo", photoFile.ok && /attachment/.test(photoFile.headers.get("content-disposition") ?? ""), `status ${photoFile.status} ${photoFile.headers.get("content-disposition")}`);
  }
  const confirmed = await call("PATCH", `/api/admin/orders/${orderId}`, { cookie: admin, json: { status: "confirmed", note: "teste" } });
  step("painel: muda o status e grava o evento", confirmed.status === 200 && confirmed.data.timeline?.length === 2, JSON.stringify(confirmed.data).slice(0, 200));
  step("painel: o pedido mostra a conta que o fez", confirmed.data.accountEmail === email, String(confirmed.data.accountEmail));
  const stats = await call("GET", "/api/admin/stats", { cookie: admin });
  step("painel: contagem por status", stats.status === 200 && stats.data.byStatus?.confirmed >= 1);
  // pagamento (migration 0006): um pagamento simulado aprovado é gravado pela função apply_order_payment
  (ctx.payments as MockPaymentProvider).simulate({ orderCode: created.orderCode, amountCents: confirmed.data.estimateCents ?? 1, status: "approved" });
  const paid = await call("POST", `/api/admin/orders/${orderId}/payment/sync`, { cookie: admin, json: {} });
  step("banco: grava o pagamento no pedido (migration 0006, apply_order_payment)", paid.status === 200 && paid.data.payment?.status === "approved", JSON.stringify(paid.data).slice(0, 300));
  const grant = await call("PATCH", `/api/admin/users/${created.userId}`, { cookie: admin, json: { bonusPreviews: 2 } });
  step("painel: libera 2 prévias extras para a conta", grant.status === 200 && grant.data.previewsLimit === 5 && grant.data.previewsUsed === 3, JSON.stringify(grant.data));
  const after = await call("POST", "/api/previews", { cookie, json: { options } });
  if (after.status === 201) created.previewIds.push(after.data.id);
  step("cota: com o bônus, a conta volta a poder gerar", after.status === 201, `status ${after.status}`);

  // 7b. voucher (migrations 0005 e 0008): o dono cria, o cliente usa (10% de desconto),
  // o banco grava o desconto e conta o uso na mesma transação do pedido
  const voucher = await call("POST", "/api/admin/vouchers", { cookie: admin, json: { label: "check:supabase", maxUses: 1 } });
  step("voucher: o dono cria (tabela vouchers)", voucher.status === 201 && /^AUMOR-/.test(voucher.data.code ?? ""), JSON.stringify(voucher.data));
  created.voucherId = voucher.data.id ?? "";
  if (after.status === 201 && voucher.status === 201) {
    await call("PUT", `/api/previews/${after.data.id}/photo`, { cookie, body: jpeg });
    await call("POST", `/api/previews/${after.data.id}/start`, { cookie });
    // a prévia só fica pronta quando alguém pergunta (como o navegador faz): espera antes do pedido
    for (let i = 0; i < 10; i++) {
      const state = await call("GET", `/api/previews/${after.data.id}`, { cookie });
      if (state.data.status === "ready" || state.data.status === "failed") break;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    const free = await call("POST", "/api/orders", {
      cookie,
      json: {
        previewIds: [after.data.id],
        customer: { name: "Teste Automático", phone: "19999991234", delivery: "retirada" },
        consent: true,
        voucherCode: voucher.data.code,
      },
    });
    created.voucherOrderCode = free.data.order?.code ?? "";
    const unit = free.data.order?.items?.[0]?.unitCents ?? 0;
    const off = Math.round(unit * (catalog.voucherDiscountPct / 100));
    step(
      `voucher: ${catalog.voucherDiscountPct}% de desconto na escultura e o pedido guarda o código (função create_order da 0008)`,
      free.status === 201 && unit > 0 && free.data.order?.voucherDiscountCents === off && free.data.order?.estimateCents === unit - off &&
        free.data.order?.voucherCode === voucher.data.code && free.data.order?.items?.[0]?.sizeId === options.sizeId,
      JSON.stringify(free.data).slice(0, 300),
    );
    // lido de novo do banco, pelo painel (a coluna voucher_discount_cents)
    const found = await call("GET", `/api/admin/orders?q=${created.voucherOrderCode}`, { cookie: admin });
    const stored = await call("GET", `/api/admin/orders/${found.data.orders?.[0]?.id ?? "nenhum"}`, { cookie: admin });
    step("banco: o desconto do voucher é gravado e lido de volta (coluna voucher_discount_cents, migration 0008)", stored.status === 200 && stored.data.voucherDiscountCents === off, JSON.stringify(stored.data).slice(0, 300));
    const used = await call("GET", `/api/admin/vouchers?q=${voucher.data.code}`, { cookie: admin });
    step("voucher: o uso é contado e o pedido aparece no voucher", used.data.vouchers?.[0]?.uses === 1 && used.data.vouchers?.[0]?.redemptions?.[0]?.orderCode === created.voucherOrderCode, JSON.stringify(used.data).slice(0, 200));
    const check = await call("POST", "/api/vouchers/check", { cookie, json: { code: voucher.data.code } });
    step("voucher: usado, o carrinho avisa que acabou", check.status === 409, `status ${check.status} ${JSON.stringify(check.data)}`);
    const usedTab = await call("GET", `/api/admin/vouchers?status=used&q=${voucher.data.code}`, { cookie: admin });
    step("voucher: aparece na aba Usados (migration 0007, coluna used_up)", usedTab.status === 200 && usedTab.data.total === 1, JSON.stringify(usedTab.data).slice(0, 200));
  }

  // 7c. lote e entrega (migration 0007): gera 2 códigos, marca 1 como entregue e confere as abas
  const batchLabel = `check-supabase ${Date.now()}`;
  const batch = await call("POST", "/api/admin/vouchers/batch", { cookie: admin, json: { count: 2, label: batchLabel, expiresOn: "2099-12-31" } });
  created.batchIds = (batch.data.vouchers ?? []).map((v: { id: string }) => v.id);
  step("voucher: o dono gera um lote de 2 códigos de uso único (insert de várias linhas)", batch.status === 201 && created.batchIds.length === 2, JSON.stringify(batch.data).slice(0, 200));
  if (created.batchIds.length === 2) {
    const marked = await call("PATCH", `/api/admin/vouchers/${created.batchIds[0]}`, { cookie: admin, json: { delivered: true, deliveredTo: "Cliente do check" } });
    step("voucher: marca como entregue, para quem (colunas delivered_to e delivered_at)", marked.status === 200 && !!marked.data.deliveredAt && marked.data.deliveredTo === "Cliente do check", JSON.stringify(marked.data).slice(0, 200));
    const tabs = await call("GET", `/api/admin/vouchers?status=to_deliver&q=${encodeURIComponent(batchLabel)}`, { cookie: admin });
    step(
      "voucher: as abas do painel filtram e contam no banco (Para entregar 1, Entregues 1)",
      tabs.status === 200 && tabs.data.total === 1 && tabs.data.counts?.to_deliver === 1 && tabs.data.counts?.delivered === 1 && tabs.data.counts?.all === 2,
      JSON.stringify(tabs.data).slice(0, 300),
    );
    const byName = await call("GET", `/api/admin/vouchers?status=delivered&q=${encodeURIComponent("cliente do check")}`, { cookie: admin });
    step("voucher: a busca acha pelo nome de quem recebeu (coluna search_text)", byName.data.total === 1, JSON.stringify(byName.data).slice(0, 200));
    const exported = await call("GET", `/api/admin/vouchers/export?status=all&q=${encodeURIComponent(batchLabel)}`, { cookie: admin });
    step("voucher: a lista inteira do lote sai para imprimir ou baixar", exported.status === 200 && exported.data.total === 2, JSON.stringify(exported.data).slice(0, 200));
  }

  // 7d. conta do dono sem travas de cliente: prévias além da cota (reserve_preview com
  // o limite do dono) e pedido sem pagamento, que já entra confirmado
  step("dono: a sessão do dono vem com prévias ilimitadas", ownerMe.data.quota?.unlimited === true, JSON.stringify(ownerMe.data.quota));
  const ownerPreviews = [];
  for (let i = 0; i < 4; i++) {
    const made = await call("POST", "/api/previews", { cookie: admin, json: { options } });
    if (made.status === 201) created.previewIds.push(made.data.id);
    ownerPreviews.push(made);
  }
  step("dono: gera 4 prévias, além da cota de 3 de um cliente (função reserve_preview)", ownerPreviews.every((r) => r.status === 201), ownerPreviews.map((r) => r.status).join(","));
  const ownerPreviewId = ownerPreviews[0]?.data.id as string | undefined;
  if (ownerPreviewId) {
    await call("PUT", `/api/previews/${ownerPreviewId}/photo`, { cookie: admin, body: jpeg });
    await call("POST", `/api/previews/${ownerPreviewId}/start`, { cookie: admin });
    for (let i = 0; i < 10; i++) {
      const state = await call("GET", `/api/previews/${ownerPreviewId}`, { cookie: admin });
      if (state.data.status === "ready" || state.data.status === "failed") break;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    const ownerOrder = await call("POST", "/api/orders", {
      cookie: admin,
      json: { previewIds: [ownerPreviewId], customer: { name: "Dono de Teste", phone: "19999991234", delivery: "retirada" }, skipPayment: true },
    });
    created.ownerOrderCode = ownerOrder.data.order?.code ?? "";
    step(
      "dono: pedido sem pagamento entra confirmado, sem botão de pagar (create_order + mudança de status no banco)",
      ownerOrder.status === 201 && ownerOrder.data.order?.status === "confirmed" && ownerOrder.data.order?.canPay === false && ownerOrder.data.order?.timeline?.length === 2,
      JSON.stringify(ownerOrder.data).slice(0, 300),
    );
  }

  // 8. arquivo 3D
  const itemId = confirmed.data.items?.[0]?.id as string;
  const model = `/api/admin/orders/${orderId}/items/${itemId}/model`;
  await call("POST", model, { cookie: admin, json: {} });
  const ready = await call("GET", model, { cookie: admin });
  step("arquivo 3D (simulado) gerado e gravado no storage", ready.data.status === "ready" && !!ready.data.stlUrl, JSON.stringify(ready.data));
  if (ready.data.stlUrl) {
    const stl = await fetch(ready.data.stlUrl);
    const bytes = new Uint8Array(await stl.arrayBuffer());
    // STL binário com o nome gravado: cabeçalho da loja (com a marca escultura=N) e 84 + 50 bytes por triângulo
    const head = new TextDecoder("latin1").decode(bytes.subarray(0, 80));
    const triangles = bytes.byteLength >= 84 ? new DataView(bytes.buffer, bytes.byteOffset).getUint32(80, true) : 0;
    step(
      "o link assinado do storage baixa o STL (binário, com o nome gravado na base)",
      stl.ok && head.startsWith("AUmor de Patas") && /escultura=\d+/.test(head) && bytes.byteLength === 84 + triangles * 50 && ready.data.name?.state === "gravado",
      `status ${stl.status}, ${bytes.byteLength} bytes, cabeçalho "${head.replace(/\0+$/, "").slice(0, 50)}", nome ${JSON.stringify(ready.data.name)}`,
    );
  }

  // 9. sair
  const out = await call("POST", "/api/auth/logout", { cookie, json: {} });
  const gone = await call("GET", "/api/auth/me", { cookie });
  step("logout: a sessão deixa de valer", out.status === 200 && gone.data.user === null);

  // 10. custos
  const spent = await ctx.store.sumCosts(new Date(Date.now() - 24 * 3600 * 1000));
  step("banco: a função sum_costs responde", Number.isFinite(spent));
} catch (error) {
  step("execução sem exceção", false, error instanceof Error ? error.message : String(error));
} finally {
  // limpeza: nada do teste fica no seu banco
  try {
    if (created.orderCode) await db.from("orders").delete().eq("code", created.orderCode);
    // o pedido leva o registro de uso junto (cascata); depois o voucher pode ser apagado
    if (created.voucherOrderCode) await db.from("orders").delete().eq("code", created.voucherOrderCode);
    if (created.ownerOrderCode) await db.from("orders").delete().eq("code", created.ownerOrderCode);
    if (created.voucherId) await db.from("vouchers").delete().eq("id", created.voucherId);
    if (created.batchIds.length) await db.from("vouchers").delete().in("id", created.batchIds);
    for (const previewId of created.previewIds) {
      const { data } = await db.from("previews").select("photo_path,image_path,stl_path,glb_path").eq("public_id", previewId).maybeSingle();
      for (const p of Object.values(data ?? {})) if (typeof p === "string") created.paths.push(p);
      await db.from("previews").delete().eq("public_id", previewId);
    }
    if (created.paths.length) await db.storage.from(ctx.config.supabaseBucket).remove(created.paths);
    // apagar o usuário do Auth leva o perfil e as sessões junto (cascata)
    if (created.userId) await db.auth.admin.deleteUser(created.userId);
    if (created.ownerId) await db.auth.admin.deleteUser(created.ownerId);
    console.log("(dados de teste apagados)");
  } catch (error) {
    console.error("Não consegui apagar tudo; confira o pedido", created.orderCode, "e as contas", email, ownerEmail, error);
  }
}

console.log(failures ? `\n${failures} verificação(ões) falharam. Veja docs/backend.md.` : "\nTudo certo: o Supabase está pronto para a loja.");
process.exit(failures ? 1 : 0);
