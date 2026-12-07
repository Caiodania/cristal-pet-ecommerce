// Valida as migrations do Supabase (0001 a 0008) num Postgres de verdade (PGlite, WASM),
// sem precisar de projeto nem de internet: gatilho do Auth, cota de prévias
// (reserve_preview), pedido com conta e endereço de entrega, cascatas e RLS.
//
//   npm run test:sql
//
// Não prova concorrência (o PGlite tem uma conexão só): a trava da linha da conta
// em reserve_preview é conferida no `npm run check:supabase`, num banco real.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const root = new URL("../../supabase/migrations/", import.meta.url);
const db = new PGlite();

let failures = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "OK   " : "FALHA"} ${name}${!ok && detail ? "  → " + detail : ""}`);
  if (!ok) failures += 1;
};
const one = async (sql, params) => (await db.query(sql, params)).rows[0];
const all = async (sql, params) => (await db.query(sql, params)).rows;
const fails = async (sql, params) => {
  try {
    await db.query(sql, params);
    return null;
  } catch (e) {
    return e;
  }
};

// o que o Supabase já traz: schemas auth e storage
await db.exec(`
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}'::jsonb);
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean);
`);

await db.exec(readFileSync(new URL("0001_init.sql", root), "utf8"));
check("0001 aplica", true);
await db.exec(readFileSync(new URL("0002_contas.sql", root), "utf8"));
check("0002 aplica por cima da 0001", true);
await db.exec(readFileSync(new URL("0003_envio.sql", root), "utf8"));
check("0003 aplica por cima da 0002", true);

// ───────── gatilho do Auth → perfil ─────────
const { id: anaId } = await one(`insert into auth.users (email, raw_user_meta_data) values ('ana@x.com', '{"name":"Ana Souza"}') returning id`);
const profile = await one(`select * from profiles where id = $1`, [anaId]);
check("gatilho: usuário novo do Auth ganha perfil com e-mail e nome", profile?.email === "ana@x.com" && profile?.name === "Ana Souza" && profile?.bonus_previews === 0, JSON.stringify(profile));
const { id: bruId } = await one(`insert into auth.users (email) values ('bru@x.com') returning id`);
check("gatilho: sem nome nos metadados, o nome fica nulo", (await one(`select name from profiles where id = $1`, [bruId])).name === null);

// ───────── reserve_preview ─────────
const reserve = (user, n) =>
  db.query(`select reserve_preview($1::jsonb, 3) as id`, [JSON.stringify({ public_id: `p-${user}-${n}`, user_id: user, ip_hash: "h", options: { sizeId: "media", poseId: "sentado", colorId: "branco" }, image_provider: "mock" })]);

for (let i = 1; i <= 3; i++) await reserve(anaId, i);
check("reserve_preview: as 3 primeiras passam", (await one(`select count(*)::int n from previews where user_id = $1`, [anaId])).n === 3);
const over = await fails(`select reserve_preview($1::jsonb, 3)`, [JSON.stringify({ public_id: "p-4", user_id: anaId, ip_hash: "h", options: {}, image_provider: "mock" })]);
check("reserve_preview: a 4ª é recusada com quota_exceeded", over?.message?.includes("quota_exceeded"), over?.message);
check("reserve_preview: o detalhe traz usadas/limite (o servidor lê)", over?.detail === "3/3", over?.detail);
check("reserve_preview: a recusada não cria linha", (await one(`select count(*)::int n from previews where user_id = $1`, [anaId])).n === 3);
check("reserve_preview: outra conta tem a sua cota", !(await fails(`select reserve_preview($1::jsonb, 3)`, [JSON.stringify({ public_id: "bru-1", user_id: bruId, ip_hash: "h", options: {}, image_provider: "mock" })])));

// quem conta e quem não conta
await db.query(`update previews set status = 'failed' where public_id = 'p-' || $1 || '-1'`, [anaId]);
check("falha libera a vaga", !(await fails(`select reserve_preview($1::jsonb, 3)`, [JSON.stringify({ public_id: "p-5", user_id: anaId, ip_hash: "h", options: {}, image_provider: "mock" })])));
await db.query(`update previews set status = 'rejected' where public_id = 'p-' || $1 || '-2'`, [anaId]);
check("foto recusada libera a vaga", !(await fails(`select reserve_preview($1::jsonb, 3)`, [JSON.stringify({ public_id: "p-6", user_id: anaId, ip_hash: "h", options: {}, image_provider: "mock" })])));
const blocked = await fails(`select reserve_preview($1::jsonb, 3)`, [JSON.stringify({ public_id: "p-7", user_id: anaId, ip_hash: "h", options: {}, image_provider: "mock" })]);
check("com 3 contando de novo, volta a recusar", blocked?.message?.includes("quota_exceeded"));
await db.query(`update previews set status = 'expired' where public_id = 'p-' || $1 || '-3'`, [anaId]);
check("prévia expirada continua contando", (await fails(`select reserve_preview($1::jsonb, 3)`, [JSON.stringify({ public_id: "p-8", user_id: anaId, ip_hash: "h", options: {}, image_provider: "mock" })]))?.message?.includes("quota_exceeded"));

// queued há mais de 1 h não conta
await db.query(`update previews set status = 'queued', created_at = now() - interval '2 hours' where public_id = 'p-' || $1 || '-3'`, [anaId]);
check("reserva sem foto há mais de 1 h libera a vaga", !(await fails(`select reserve_preview($1::jsonb, 3)`, [JSON.stringify({ public_id: "p-9", user_id: anaId, ip_hash: "h", options: {}, image_provider: "mock" })])));

// bônus
await db.query(`update profiles set bonus_previews = 2 where id = $1`, [anaId]);
check("bônus soma ao limite", !(await fails(`select reserve_preview($1::jsonb, 3)`, [JSON.stringify({ public_id: "p-10", user_id: anaId, ip_hash: "h", options: {}, image_provider: "mock" })])));
check("bônus não pode ser negativo", !!(await fails(`update profiles set bonus_previews = -1 where id = $1`, [anaId])));

const ghost = await fails(`select reserve_preview($1::jsonb, 3)`, [JSON.stringify({ public_id: "x", user_id: "00000000-0000-4000-8000-000000000000", ip_hash: "h", options: {}, image_provider: "mock" })]);
check("conta que não existe: erro claro", ghost?.message?.includes("profile_not_found"), ghost?.message);

// ───────── create_order com conta ─────────
const { id: previewId } = await one(`select id from previews where user_id = $1 and status = 'queued' limit 1`, [anaId]);
const orderId = (await one(`select create_order($1::jsonb, $2::jsonb) as id`, [
  JSON.stringify({ code: "CP-AAA111", view_token: "tok", user_id: anaId, customer_name: "Ana", consent_at: new Date().toISOString() }),
  JSON.stringify([{ preview_id: previewId, size_id: "media", pose_id: "sentado", color_id: "branco", catalog_version: "t" }]),
])).id;
check("create_order grava a conta que fez o pedido", (await one(`select user_id from orders where id = $1`, [orderId])).user_id === anaId);
const anon = (await one(`select create_order($1::jsonb, '[]'::jsonb) as id`, [JSON.stringify({ code: "CP-BBB222", view_token: "t2", consent_at: new Date().toISOString() })])).id;
check("create_order sem conta continua aceito (pedidos antigos)", (await one(`select user_id from orders where id = $1`, [anon])).user_id === null);

// ───────── envio (0003) ─────────
const address = { cep: "13330000", street: "Rua México", number: "311", neighborhood: "Centro", city: "Indaiatuba", state: "SP" };
const { id: bruPreview } = await one(
  `select reserve_preview($1::jsonb, 3) as id`,
  [JSON.stringify({ public_id: "bru-envio", user_id: bruId, ip_hash: "h", options: {}, image_provider: "mock" })],
);
const shipped = (
  await one(`select create_order($1::jsonb, $2::jsonb) as id`, [
    JSON.stringify({
      code: "CP-CCC333", view_token: "t3", user_id: bruId, customer_name: "Bru", customer_phone: "19999991234",
      city: "Indaiatuba", delivery_method: "entrega", shipping_address: address, consent_at: new Date().toISOString(),
    }),
    JSON.stringify([{ preview_id: bruPreview, size_id: "media", pose_id: "sentado", color_id: "branco", catalog_version: "t" }]),
  ])
).id;
const row = await one(`select delivery_method, shipping_address from orders where id = $1`, [shipped]);
check("create_order grava o modo de entrega e o endereço (JSON)", row.delivery_method === "entrega" && row.shipping_address?.street === "Rua México" && row.shipping_address?.cep === "13330000", JSON.stringify(row));
const pickup = (
  await one(`select create_order($1::jsonb, '[]'::jsonb) as id`, [
    JSON.stringify({ code: "CP-DDD444", view_token: "t4", delivery_method: "retirada", shipping_address: null, consent_at: new Date().toISOString() }),
  ])
).id;
const pickupRow = await one(`select delivery_method, shipping_address from orders where id = $1`, [pickup]);
check("retirada: o endereço nulo vira NULL de verdade (não o JSON 'null')", pickupRow.delivery_method === "retirada" && pickupRow.shipping_address === null, JSON.stringify(pickupRow));
check(
  "modo de entrega inválido é recusado pelo banco",
  !!(await fails(`select create_order($1::jsonb, '[]'::jsonb)`, [JSON.stringify({ code: "CP-EEE555", view_token: "t5", delivery_method: "drone", consent_at: new Date().toISOString() })])),
);

// ───────── quadros (0004) sobre dados já existentes ─────────
await db.exec(readFileSync(new URL("0004_quadros.sql", root), "utf8"));
check("0004 aplica preservando pedidos existentes", !!(await one(`select id from orders where id = $1`, [orderId])));
const oldItem = await one(`select * from order_items where order_id = $1`, [orderId]);
check("item antigo continua escultura com as opções preservadas", oldItem.product_type === "escultura" && oldItem.options.poseId === "sentado" && oldItem.options.colorId === "branco");
const portraitOptions = { productType: "quadro", sizeId: "30x40", styleId: "aquarela", frameId: "natural", petName: "Mel" };
const portraitPreview = (await one(`select reserve_preview($1::jsonb, 3) as id`, [JSON.stringify({ public_id: "bru-quadro", user_id: bruId, ip_hash: "h", options: portraitOptions, image_provider: "mock" })])).id;
const legacyPreview = (await one(`select id from previews where public_id = 'bru-1'`)).id;
const mixedId = (await one(`select create_order($1::jsonb, $2::jsonb) as id`, [
  JSON.stringify({ code: "CP-MIX111", view_token: "mixed", user_id: bruId, delivery_method: "entrega", shipping_address: address, consent_at: new Date().toISOString() }),
  JSON.stringify([
    { preview_id: portraitPreview, size_id: "30x40", product_type: "quadro", options: portraitOptions, catalog_version: "quadros-1" },
    { preview_id: legacyPreview, size_id: "media", pose_id: "sentado", color_id: "branco", catalog_version: "t" },
  ]),
])).id;
const mixed = await all(`select * from order_items where order_id = $1 order by product_type`, [mixedId]);
check("pedido misto guarda quadro e escultura com opções independentes", mixed.length === 2 && mixed[0].product_type === "escultura" && mixed[1].options.frameId === "natural" && mixed[1].pose_id === null && mixed[1].color_id === null);
check("opções de quadro incompletas são recusadas", !!(await fails(`update order_items set options = options - 'frameId' where order_id = $1 and product_type = 'quadro'`, [mixedId])));
check("tipo de produto inválido é recusado", !!(await fails(`update order_items set product_type = 'outro' where order_id = $1`, [mixedId])));

const generationUser = (await one(`insert into auth.users (email) values ('geracao@x.com') returning id`)).id;
const generationPreview = (await one(`select reserve_preview($1::jsonb, 3) as id`, [JSON.stringify({ public_id: "generation-1", user_id: generationUser, ip_hash: "h", options: portraitOptions, image_provider: "nano-banana" })])).id;
await db.query(`update previews set photo_path = 'photos/test.jpg' where id = $1`, [generationPreview]);
const claimed = (await one(`select claim_preview_generation('generation-1', 'nano-banana', 20, 30, 3) as preview`)).preview;
check("geração reserva estado e custo antes da IA", claimed.status === "generating" && claimed.image_cost_cents === 20 && !!claimed.started_at);
check("mesma geração não pode ser iniciada duas vezes", (await fails(`select claim_preview_generation('generation-1', 'nano-banana', 20, 100, 3)`))?.message.includes("generation_conflict"));
await db.query(`update previews set status = 'failed' where id = $1`, [generationPreview]);
check("nova tentativa não ultrapassa orçamento já reservado", (await fails(`select claim_preview_generation('generation-1', 'nano-banana', 20, 30, 3)`))?.message.includes("budget_exceeded"));
check("tentativa recusada não aumenta custo", (await one(`select image_cost_cents from previews where id = $1`, [generationPreview])).image_cost_cents === 20);
await one(`select claim_preview_generation('generation-1', 'nano-banana', 20, 100, 3)`);
check("retry autorizado acumula o custo", (await one(`select image_cost_cents from previews where id = $1`, [generationPreview])).image_cost_cents === 40);

// ───────── vouchers (0005) ─────────
const v0005 = readFileSync(new URL("0005_vouchers.sql", root), "utf8");
await db.exec(v0005);
check("0005 aplica por cima da 0004", true);
// quem rodou a 1ª versão da 0005 (com free_items e voucher_cents) roda esta de novo: converge
await db.exec(`alter table vouchers add column free_items integer not null default 1;
  alter table orders add column voucher_cents integer not null default 0;`);
await db.exec(v0005);
const leftovers = await all(`select table_name, column_name from information_schema.columns
  where (table_name = 'vouchers' and column_name = 'free_items') or (table_name = 'orders' and column_name = 'voucher_cents')`);
check("0005 roda de novo sem erro e tira as colunas da 1ª versão", leftovers.length === 0, JSON.stringify(leftovers));

const vUser1 = (await one(`insert into auth.users (email) values ('voucher1@x.com') returning id`)).id;
const vUser2 = (await one(`insert into auth.users (email) values ('voucher2@x.com') returning id`)).id;
const vUser3 = (await one(`insert into auth.users (email) values ('voucher3@x.com') returning id`)).id;
await db.query(`update profiles set bonus_previews = 10 where id in ($1, $2, $3)`, [vUser1, vUser2, vUser3]);
const sculptureOptions = { sizeId: "media", poseId: "sentado", colorId: "branco" };
const vPreview = async (user, n) => (await one(`select reserve_preview($1::jsonb, 3) as id`, [JSON.stringify({ public_id: `v-${n}`, user_id: user, ip_hash: "h", options: sculptureOptions, image_provider: "mock" })])).id;
const voucher = await one(`insert into vouchers (code, max_uses) values ('PRESENTE-1', 2) returning *`);
check("voucher novo: ativo, sem usos", voucher.active === true && voucher.uses === 0);
check("código fora do padrão é recusado", !!(await fails(`insert into vouchers (code) values ('com espaço')`)));
check("código repetido é recusado", !!(await fails(`insert into vouchers (code) values ('PRESENTE-1')`)));

// a escultura de presente é o item no tamanho Mini (10 cm) — regra da 0005, trocada pela 0008
const gift = (previewId, unitCents = 0) => ({ preview_id: previewId, size_id: "mini", pose_id: "sentado", color_id: "branco", unit_cents: unitCents, catalog_version: "t" });
const bought = (previewId) => ({ preview_id: previewId, size_id: "media", pose_id: "sentado", color_id: "branco", unit_cents: 24000, catalog_version: "t" });
const orderArgs = (user, n, items, extra = {}) => [
  JSON.stringify({ code: `CP-V${n}`, view_token: `v${n}`, user_id: user, estimate_cents: 0, voucher_id: voucher.id, consent_at: new Date().toISOString(), ...extra }),
  JSON.stringify(items),
];
const orderWith = async (user, n, items, extra) => (await one(`select create_order($1::jsonb, $2::jsonb) as id`, orderArgs(user, n, items, extra))).id;
const refused = (user, n, items, extra) => fails(`select create_order($1::jsonb, $2::jsonb)`, orderArgs(user, n, items, extra));

// o valor que chega para o presente não importa: ele é gravado a 0
const vOrder = await orderWith(vUser1, "AAA11", [gift(await vPreview(vUser1, 1), 999)]);
const saved = await one(`select voucher_id, voucher_code, estimate_cents from orders where id = $1`, [vOrder]);
check("pedido guarda o voucher e o código", saved.voucher_id === voucher.id && saved.voucher_code === "PRESENTE-1" && saved.estimate_cents === 0, JSON.stringify(saved));
const savedItem = await one(`select size_id, unit_cents, options->>'sizeId' as option_size from order_items where order_id = $1`, [vOrder]);
check("a escultura de presente sai em Mini, a 0", savedItem.size_id === "mini" && savedItem.option_size === "mini" && savedItem.unit_cents === 0, JSON.stringify(savedItem));
check("o uso é contado e registrado com a conta", (await one(`select uses from vouchers where id = $1`, [voucher.id])).uses === 1 && (await one(`select count(*)::int n from voucher_redemptions where voucher_id = $1 and user_id = $2`, [voucher.id, vUser1])).n === 1);

const reuse = await refused(vUser1, "AAA12", [gift(await vPreview(vUser1, 2))]);
check("a mesma conta não usa o voucher duas vezes", reuse?.message?.includes("voucher_already_used"), reuse?.message);
check("pedido recusado não fica gravado (transação inteira desfeita)", (await one(`select count(*)::int n from orders where code = 'CP-VAAA12'`)).n === 0 && (await one(`select uses from vouchers where id = $1`, [voucher.id])).uses === 1);

const p2a = await vPreview(vUser2, 3);
const p2b = await vPreview(vUser2, 4);
const noGift = await refused(vUser2, "AAA13", [bought(p2a)]);
check("voucher sem a escultura de presente é recusado", noGift?.message?.includes("voucher_item_mismatch"), noGift?.message);
const twoGifts = await refused(vUser2, "AAA13", [gift(p2a), gift(p2b)]);
check("duas esculturas de presente num voucher só são recusadas", twoGifts?.message?.includes("voucher_item_mismatch"), twoGifts?.message);
const giftAlone = await refused(vUser2, "AAA13", [gift(p2a)], { voucher_id: null });
check("Mini sem voucher (escultura de graça sem voucher) é recusada", giftAlone?.message?.includes("voucher_item_mismatch"), giftAlone?.message);
await orderWith(vUser2, "AAA14", [bought(p2a), gift(p2b)], { estimate_cents: 24000 });
check("outra conta usa (2 de 2), com uma escultura comprada junto", (await one(`select uses from vouchers where id = $1`, [voucher.id])).uses === 2);

const p3 = await vPreview(vUser3, 5);
const usedUp = await refused(vUser3, "AAA15", [gift(p3)]);
check("esgotado: o 3º uso é recusado", usedUp?.message?.includes("voucher_used_up"), usedUp?.message);
await db.query(`update vouchers set max_uses = 5, expires_at = now() - interval '1 minute' where id = $1`, [voucher.id]);
const expired = await refused(vUser3, "AAA16", [gift(p3)]);
check("vencido é recusado", expired?.message?.includes("voucher_expired"), expired?.message);
await db.query(`update vouchers set expires_at = null, active = false where id = $1`, [voucher.id]);
const disabled = await refused(vUser3, "AAA17", [gift(p3)]);
check("desativado é recusado", disabled?.message?.includes("voucher_invalid"), disabled?.message);
const plain = await orderWith(vUser3, "AAA18", [bought(p3)], { voucher_id: null, estimate_cents: 24000 });
const plainRow = await one(`select voucher_id, voucher_code from orders where id = $1`, [plain]);
check("pedido sem voucher: nada de voucher gravado", plainRow.voucher_id === null && plainRow.voucher_code === null, JSON.stringify(plainRow));
check("voucher já usado não pode ser apagado (o histórico dos pedidos fica)", !!(await fails(`delete from vouchers where id = $1`, [voucher.id])));
const vRls = await all(`select relname, relrowsecurity from pg_class where relname in ('vouchers','voucher_redemptions')`);
check("RLS ligado nas tabelas de voucher", vRls.length === 2 && vRls.every((r) => r.relrowsecurity), JSON.stringify(vRls));

// ───────── pagamentos (0006) ─────────
const v0006 = readFileSync(new URL("0006_pagamentos.sql", root), "utf8");
await db.exec(v0006);
await db.exec(v0006);
check("0006 aplica por cima da 0005 e roda de novo sem erro", true);
const applyPay = async (status, cents, confirmNote, event) =>
  (await one(`select apply_order_payment($1, $2::jsonb, $3, $4::jsonb) as confirmed`, [
    plain,
    JSON.stringify({ provider: "mercadopago", id: "123456", status, status_detail: "x", method: "pix", installments: 1, paid_cents: cents, paid_at: status === "approved" ? "2026-11-22T12:00:00-03:00" : null }),
    confirmNote,
    event ? JSON.stringify(event) : null,
  ])).confirmed;
const payRow = () => one(`select status, payment_status, payment_id, payment_method, paid_cents, paid_at from orders where id = $1`, [plain]);
const confirmedEvents = async () => (await one(`select count(*)::int n from order_events where order_id = $1 and status = 'confirmed'`, [plain])).n;
check("Pix pendente: grava o pagamento sem confirmar", (await applyPay("pending", 24000, null, null)) === false && (await payRow()).status === "new" && (await payRow()).payment_status === "pending");
check("aprovado: confirma o pedido novo, com o evento do cliente", (await applyPay("approved", 24000, "Pagamento aprovado pelo Mercado Pago (Pix).", null)) === true && (await payRow()).status === "confirmed" && (await confirmedEvents()) === 1, JSON.stringify(await payRow()));
check("aprovado de novo (aviso repetido): não confirma duas vezes", (await applyPay("approved", 24000, "Pagamento aprovado pelo Mercado Pago (Pix).", null)) === false && (await confirmedEvents()) === 1);
const paidRow = await payRow();
check("guarda número, forma, valor e data do pagamento", paidRow.payment_id === "123456" && paidRow.payment_method === "pix" && paidRow.paid_cents === 24000 && !!paidRow.paid_at, JSON.stringify(paidRow));
await applyPay("refunded", 24000, null, { status: "confirmed", note: "[interno] Pagamento nº 123456 devolvido no Mercado Pago." });
check("devolvido: anota na linha do tempo sem mudar o status do pedido", (await payRow()).status === "confirmed" && (await payRow()).payment_status === "refunded" && !!(await one(`select 1 as ok from order_events where order_id = $1 and note like '[interno] Pagamento nº 123456 devolvido%'`, [plain])));
check("status de pagamento fora da lista é recusado", !!(await fails(`update orders set payment_status = 'pago' where id = $1`, [plain])));
check("pedido inexistente dá erro (não grava nada)", (await fails(`select apply_order_payment('00000000-0000-4000-8000-000000000000', '{}'::jsonb, null, null)`))?.message?.includes("order_not_found"));

// ───────── vouchers em lote e entrega (0007) ─────────
const v0007 = readFileSync(new URL("0007_vouchers_entrega.sql", root), "utf8");
await db.exec(v0007);
await db.exec(v0007);
check("0007 aplica por cima da 0006 e roda de novo sem erro", true);
const vouchersBefore = (await one(`select count(*)::int n from vouchers`)).n;
check("0007 não mexe nos vouchers que já existem", vouchersBefore > 0 && (await one(`select count(*)::int n from vouchers where delivered_at is null and delivered_to is null`)).n === vouchersBefore);
// lote num insert só: um código repetido derruba o lote inteiro
check("lote com um código repetido não grava nenhum", !!(await fails(`insert into vouchers (code, label) values ('LOTE-0001', 'Natal 2026'), ('LOTE-0001', 'Natal 2026')`)) && (await one(`select count(*)::int n from vouchers where code = 'LOTE-0001'`)).n === 0);
await db.query(`insert into vouchers (code, label) values ('LOTE-0001', 'Natal 2026'), ('LOTE-0002', 'Natal 2026')`);
await db.query(`update vouchers set delivered_to = 'Maria Souza', delivered_at = now() where code = 'LOTE-0002'`);
const lote = await all(`select code, used_up, search_text, delivered_to from vouchers where code like 'LOTE-%' order by code`);
check("used_up e search_text são calculados pelo banco", lote[0].used_up === false && lote[1].search_text === "lote-0002 natal 2026 maria souza", JSON.stringify(lote));
await db.query(`update vouchers set uses = 1 where code = 'LOTE-0001'`);
check("used_up acompanha o uso (uses >= max_uses)", (await one(`select used_up from vouchers where code = 'LOTE-0001'`)).used_up === true);
check("used_up não pode ser escrito à mão", !!(await fails(`update vouchers set used_up = false where code = 'LOTE-0001'`)));
check("para quem foi entregue: no máximo 120 caracteres", !!(await fails(`update vouchers set delivered_to = repeat('x', 121) where code = 'LOTE-0002'`)));
const toDeliver = await all(`select code from vouchers where active and not used_up and delivered_at is null and (expires_at is null or expires_at >= now()) and code like 'LOTE-%'`);
check("'Para entregar' (o filtro do painel): só o que está ativo, sem uso e sem entrega", toDeliver.length === 0, JSON.stringify(toDeliver));

// ───────── voucher = 10% de desconto, sem a Mini (0008) ─────────
const ordersBefore0008 = (await one(`select count(*)::int n from orders`)).n;
const v0008 = readFileSync(new URL("0008_voucher_desconto.sql", root), "utf8");
await db.exec(v0008);
await db.exec(v0008);
check("0008 aplica por cima da 0007 e roda de novo sem erro", true);
const oldGiftOrder = await one(`select voucher_discount_cents, estimate_cents from orders where id = $1`, [vOrder]);
check(
  "0008 não mexe nos pedidos antigos: a Mini de presente continua, com desconto de voucher 0",
  oldGiftOrder.voucher_discount_cents === 0 && oldGiftOrder.estimate_cents === 0 && (await one(`select count(*)::int n from orders`)).n === ordersBefore0008 &&
    (await one(`select size_id from order_items where order_id = $1`, [vOrder])).size_id === "mini",
  JSON.stringify(oldGiftOrder),
);
const discountVoucher = await one(`insert into vouchers (code, max_uses) values ('CRISTAL-NATAL', 100) returning id`);
const dUser1 = (await one(`insert into auth.users (email) values ('desconto1@x.com') returning id`)).id;
const dUser2 = (await one(`insert into auth.users (email) values ('desconto2@x.com') returning id`)).id;
await db.query(`update profiles set bonus_previews = 10 where id in ($1, $2)`, [dUser1, dUser2]);
const dArgs = (user, n, items, extra = {}) => [
  JSON.stringify({ code: `CP-D${n}`, view_token: `d${n}`, user_id: user, estimate_cents: 21600, voucher_id: discountVoucher.id, voucher_discount_cents: 2400, consent_at: new Date().toISOString(), ...extra }),
  JSON.stringify(items),
];
const dOrder = (await one(`select create_order($1::jsonb, $2::jsonb) as id`, dArgs(dUser1, "AAA21", [bought(await vPreview(dUser1, 21))]))).id;
const dRow = await one(`select voucher_code, voucher_discount_cents, estimate_cents from orders where id = $1`, [dOrder]);
check("voucher de desconto: o pedido grava o código e o desconto", dRow.voucher_code === "CRISTAL-NATAL" && dRow.voucher_discount_cents === 2400 && dRow.estimate_cents === 21600, JSON.stringify(dRow));
check("o item comprado fica no preço dele (o desconto é do pedido)", (await one(`select size_id, unit_cents from order_items where order_id = $1`, [dOrder])).unit_cents === 24000);
check("o uso do voucher de desconto é contado", (await one(`select uses from vouchers where id = $1`, [discountVoucher.id])).uses === 1);
const dReuse = await fails(`select create_order($1::jsonb, $2::jsonb)`, dArgs(dUser1, "AAA22", [bought(await vPreview(dUser1, 22))]));
check("a mesma conta não usa o voucher de desconto duas vezes", dReuse?.message?.includes("voucher_already_used"), dReuse?.message);
const dMini = await fails(`select create_order($1::jsonb, $2::jsonb)`, dArgs(dUser2, "AAA23", [gift(await vPreview(dUser2, 23))]));
check("a Mini de 10 cm não é mais aceita num pedido novo", dMini?.message?.includes("voucher_item_mismatch"), dMini?.message);
const dMiniAlone = await fails(`select create_order($1::jsonb, $2::jsonb)`, dArgs(dUser2, "AAA24", [gift(await vPreview(dUser2, 24))], { voucher_id: null }));
check("...nem sem voucher", dMiniAlone?.message?.includes("voucher_item_mismatch"), dMiniAlone?.message);
const dNoVoucher = (await one(`select create_order($1::jsonb, $2::jsonb) as id`, dArgs(dUser2, "AAA25", [bought(await vPreview(dUser2, 25))], { voucher_id: null, estimate_cents: 24000 }))).id;
const dNoVoucherRow = await one(`select voucher_id, voucher_discount_cents from orders where id = $1`, [dNoVoucher]);
check("sem voucher, o desconto de voucher é gravado 0 (mesmo que chegue outro valor)", dNoVoucherRow.voucher_id === null && dNoVoucherRow.voucher_discount_cents === 0, JSON.stringify(dNoVoucherRow));
check("desconto de voucher negativo é recusado", !!(await fails(`update orders set voucher_discount_cents = -1 where id = $1`, [dOrder])));

// ───────── sessões e remoção de conta ─────────
await db.query(`insert into customer_sessions (token_hash, user_id, expires_at) values ('hash1', $1, now() + interval '30 days')`, [anaId]);
check("sessão guarda hash, conta e validade", (await one(`select count(*)::int n from customer_sessions where user_id = $1`, [anaId])).n === 1);
check("sessão exige conta que existe", !!(await fails(`insert into customer_sessions (token_hash, user_id, expires_at) values ('h2', '00000000-0000-4000-8000-000000000000', now())`)));
await db.query(`delete from auth.users where id = $1`, [anaId]);
check("apagar o usuário do Auth leva o perfil e as sessões junto (cascata)", (await one(`select count(*)::int n from profiles where id = $1`, [anaId])).n === 0 && (await one(`select count(*)::int n from customer_sessions where user_id = $1`, [anaId])).n === 0);
check("...e os pedidos e prévias ficam, sem dono (set null)", (await one(`select count(*)::int n from orders where code = 'CP-AAA111' and user_id is null`)).n === 1 && (await one(`select count(*)::int n from previews where user_id is null`)).n >= 1);

// ───────── RLS ─────────
const rls = await all(`select relname, relrowsecurity from pg_class where relname in ('profiles','customer_sessions','previews','orders') order by relname`);
check("RLS ligado nas tabelas novas e nas antigas", rls.length === 4 && rls.every((r) => r.relrowsecurity), JSON.stringify(rls));
const policies = (await one(`select count(*)::int n from pg_policies`)).n;
check("nenhuma política criada (só a chave de serviço acessa)", policies === 0);

console.log(failures ? `\n${failures} FALHA(S)` : "\nTudo certo.");
process.exit(failures ? 1 : 0);
