// Vouchers: presente do dono. Um código vale `voucherDiscountPct` (10%) de
// desconto nas esculturas do pedido (até 07/12/2026 valia uma escultura Mini de
// 10 cm). O dono cria e controla no painel; o cliente aplica no carrinho.
//
// Regras que o servidor impõe (o navegador não decide nenhuma delas):
//  - o voucher precisa estar ativo, dentro da validade e com usos sobrando;
//  - cada conta usa o mesmo voucher uma vez só;
//  - o desconto é nas esculturas (quadros são do parceiro), um voucher por pedido;
//  - o uso é gravado junto com o pedido, na mesma transação (veja store.createOrder).

import { catalog } from "../../content/estatua";
import {
  VOUCHER_CODE_PATTERN,
  normalizeVoucherCode,
  type AdminVoucherDto,
  type VoucherCheckDto,
  type VoucherFilter,
  type VoucherStatus,
} from "../../lib/loja/tipos";
import type { Ctx } from "../context";
import { newVoucherCode } from "../crypto";
import { HttpError } from "../http";
import { voucherError, type ProfileRecord, type VoucherRecord } from "../store/types";

export function voucherStatusOf(voucher: VoucherRecord, now: Date): VoucherStatus {
  if (!voucher.active) return "disabled";
  if (voucher.uses >= voucher.maxUses) return "used_up";
  if (voucher.expiresAt && Date.parse(voucher.expiresAt) < now.getTime()) return "expired";
  return "active";
}

/** O voucher que esta conta pode usar agora; senão, o motivo (voucherError). */
export async function findUsableVoucher(ctx: Ctx, user: ProfileRecord, rawCode: string): Promise<VoucherRecord> {
  const code = normalizeVoucherCode(rawCode);
  const voucher = VOUCHER_CODE_PATTERN.test(code) ? await ctx.store.getVoucherByCode(code) : null;
  const status = voucher ? voucherStatusOf(voucher, ctx.now()) : "disabled";
  // desativado e inexistente dão a mesma resposta
  if (!voucher || status === "disabled") throw voucherError("voucher_invalid");
  if (status === "used_up") throw voucherError("voucher_used_up");
  if (status === "expired") throw voucherError("voucher_expired");
  if (await ctx.store.hasRedeemedVoucher(voucher.id, user.id)) throw voucherError("voucher_already_used");
  return voucher;
}

/** O carrinho confere o código antes do pedido, para mostrar o total certo. */
export async function checkVoucher(ctx: Ctx, user: ProfileRecord, code: string): Promise<VoucherCheckDto> {
  const voucher = await findUsableVoucher(ctx, user, code);
  return { code: voucher.code, pct: catalog.voucherDiscountPct };
}

// ───────── Dono ─────────

export type VoucherInput = {
  /** Vazio = o sistema gera (AUMOR-XXXXXX). */
  code?: string;
  label?: string;
  maxUses: number;
  /** Último dia em que vale (AAAA-MM-DD); vale até 23:59 de Brasília. */
  expiresOn?: string;
};

/** Lote: vários códigos gerados, cada um para UMA pessoa (o presente que o dono entrega). */
export type VoucherBatchInput = {
  count: number;
  /** Motivo ou nome do lote (ex.: Natal 2026). Vazio = "Lote de 22/11/2026". */
  label?: string;
  expiresOn?: string;
};

export type VoucherPatchInput = {
  active?: boolean;
  label?: string | null;
  maxUses?: number;
  expiresOn?: string | null;
  /** true = entregue (para quem, opcional); false = desfaz (volta para "Para entregar"). */
  delivered?: boolean;
  deliveredTo?: string | null;
};

/** O máximo de códigos num lote (e numa lista para imprimir ou baixar). */
export const MAX_BATCH = 100;
export const MAX_EXPORT = 1000;

/** "2026-12-31" → o último instante desse dia em Brasília (UTC−3, sem horário de verão desde 2019). */
const endOfDay = (date: string) => new Date(`${date}T23:59:59.999-03:00`).toISOString();

const dateBr = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" });

function expiryOf(ctx: Ctx, expiresOn?: string): string | undefined {
  const expiresAt = expiresOn ? endOfDay(expiresOn) : undefined;
  if (expiresAt && Date.parse(expiresAt) < ctx.now().getTime()) {
    throw new HttpError(400, "invalid_input", "Essa data de validade já passou.");
  }
  return expiresAt;
}

/** O voucher para o painel. Com `withRedemptions` false, não busca os pedidos (lista para imprimir/baixar). */
async function voucherDto(ctx: Ctx, voucher: VoucherRecord, withRedemptions = true): Promise<AdminVoucherDto> {
  const redemptions = withRedemptions ? await ctx.store.listVoucherRedemptions(voucher.id) : [];
  const emails = new Map<string, string | undefined>();
  for (const r of redemptions) {
    if (r.userId && !emails.has(r.userId)) emails.set(r.userId, (await ctx.store.getProfile(r.userId))?.email);
  }
  return {
    id: voucher.id,
    code: voucher.code,
    label: voucher.label,
    maxUses: voucher.maxUses,
    uses: voucher.uses,
    expiresAt: voucher.expiresAt,
    active: voucher.active,
    status: voucherStatusOf(voucher, ctx.now()),
    createdAt: voucher.createdAt,
    deliveredTo: voucher.deliveredTo,
    deliveredAt: voucher.deliveredAt,
    redemptions: redemptions.map((r) => ({
      orderId: r.orderId,
      orderCode: r.orderCode,
      at: r.at,
      accountEmail: r.userId ? emails.get(r.userId) : undefined,
    })),
  };
}

const isCodeTaken = (error: unknown) => error instanceof HttpError && error.code === "voucher_exists";

export async function createVoucher(ctx: Ctx, input: VoucherInput): Promise<AdminVoucherDto> {
  const base = { label: input.label, maxUses: input.maxUses, expiresAt: expiryOf(ctx, input.expiresOn) };
  if (input.code) return voucherDto(ctx, await ctx.store.createVoucher({ ...base, code: input.code }));
  // código gerado: tenta outro na (raríssima) repetição
  for (let attempt = 0; ; attempt++) {
    try {
      return await voucherDto(ctx, await ctx.store.createVoucher({ ...base, code: newVoucherCode() }));
    } catch (error) {
      if (!isCodeTaken(error) || attempt === 4) throw error;
    }
  }
}

/**
 * Gera um lote de códigos de uso único (cada um é o presente de uma pessoa), todos
 * com o mesmo motivo e a mesma validade. Grava tudo de uma vez: ou o lote inteiro
 * existe, ou nenhum código (num código repetido, sorteia o lote de novo).
 */
export async function createVoucherBatch(ctx: Ctx, input: VoucherBatchInput): Promise<{ vouchers: AdminVoucherDto[] }> {
  const expiresAt = expiryOf(ctx, input.expiresOn);
  const label = input.label || `Lote de ${dateBr.format(ctx.now())}`;
  for (let attempt = 0; ; attempt++) {
    const codes = new Set<string>();
    while (codes.size < input.count) codes.add(newVoucherCode());
    try {
      const created = await ctx.store.createVouchers([...codes].map((code) => ({ code, label, maxUses: 1, expiresAt })));
      const sorted = created.sort((a, b) => a.code.localeCompare(b.code));
      return { vouchers: await Promise.all(sorted.map((v) => voucherDto(ctx, v, false))) };
    } catch (error) {
      if (!isCodeTaken(error) || attempt === 4) throw error;
    }
  }
}

export async function listVouchers(
  ctx: Ctx,
  filter: { q?: string; status?: VoucherFilter; page: number },
): Promise<{ vouchers: AdminVoucherDto[]; total: number; pageSize: number; counts: Record<VoucherFilter, number> }> {
  const pageSize = 20;
  const now = ctx.now().toISOString();
  const [{ rows, total }, counts] = await Promise.all([
    ctx.store.listVouchers({
      q: filter.q,
      status: filter.status ?? "all",
      now,
      limit: pageSize,
      offset: (filter.page - 1) * pageSize,
    }),
    ctx.store.countVouchers({ q: filter.q, now }),
  ]);
  return { vouchers: await Promise.all(rows.map((v) => voucherDto(ctx, v))), total, pageSize, counts };
}

/** A lista inteira (sem os pedidos), para copiar, imprimir os cartões ou baixar a planilha. */
export async function exportVouchers(
  ctx: Ctx,
  filter: { q?: string; status?: VoucherFilter },
): Promise<{ vouchers: AdminVoucherDto[]; total: number }> {
  const { rows, total } = await ctx.store.listVouchers({
    q: filter.q,
    status: filter.status ?? "all",
    now: ctx.now().toISOString(),
    limit: MAX_EXPORT,
    offset: 0,
  });
  return { vouchers: await Promise.all(rows.map((v) => voucherDto(ctx, v, false))), total };
}

export async function updateVoucher(ctx: Ctx, id: string, input: VoucherPatchInput): Promise<AdminVoucherDto> {
  const voucher = await ctx.store.getVoucherById(id);
  if (!voucher) throw new HttpError(404, "not_found", "Voucher não encontrado.");
  if (input.maxUses !== undefined && input.maxUses < voucher.uses) {
    throw new HttpError(400, "invalid_input", `Este voucher já foi usado ${voucher.uses} vez(es): o limite não pode ficar abaixo disso.`);
  }
  // entregue: guarda a data da 1ª marcação (mudar só o nome não muda a data); desfazer limpa os dois
  const delivery =
    input.delivered === true
      ? { deliveredAt: voucher.deliveredAt ?? ctx.now().toISOString(), deliveredTo: input.deliveredTo === undefined ? undefined : input.deliveredTo }
      : input.delivered === false
        ? { deliveredAt: null, deliveredTo: null }
        : { deliveredTo: input.deliveredTo };
  const updated = await ctx.store.updateVoucher(id, {
    active: input.active,
    label: input.label,
    maxUses: input.maxUses,
    expiresAt: input.expiresOn === undefined ? undefined : input.expiresOn === null ? null : endOfDay(input.expiresOn),
    ...delivery,
  });
  return voucherDto(ctx, updated);
}
