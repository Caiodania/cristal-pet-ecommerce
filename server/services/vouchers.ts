// Vouchers: presente do dono. Um código vale uma escultura Mini de 10 cm, de
// graça (tamanho que não é vendido). O dono cria e controla no painel; o cliente
// aplica no carrinho e escolhe qual escultura do carrinho vira a Mini.
//
// Regras que o servidor impõe (o navegador não decide nenhuma delas):
//  - o voucher precisa estar ativo, dentro da validade e com usos sobrando;
//  - cada conta usa o mesmo voucher uma vez só;
//  - o presente é uma escultura (quadros são do parceiro), uma por pedido;
//  - o uso é gravado junto com o pedido, na mesma transação (veja store.createOrder).

import {
  VOUCHER_CODE_PATTERN,
  normalizeVoucherCode,
  type AdminVoucherDto,
  type VoucherCheckDto,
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
  return { code: voucher.code };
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

export type VoucherPatchInput = {
  active?: boolean;
  label?: string | null;
  maxUses?: number;
  expiresOn?: string | null;
};

/** "2026-12-31" → o último instante desse dia em Brasília (UTC−3, sem horário de verão desde 2019). */
const endOfDay = (date: string) => new Date(`${date}T23:59:59.999-03:00`).toISOString();

async function voucherDto(ctx: Ctx, voucher: VoucherRecord): Promise<AdminVoucherDto> {
  const redemptions = await ctx.store.listVoucherRedemptions(voucher.id);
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
    redemptions: redemptions.map((r) => ({
      orderId: r.orderId,
      orderCode: r.orderCode,
      at: r.at,
      accountEmail: r.userId ? emails.get(r.userId) : undefined,
    })),
  };
}

export async function createVoucher(ctx: Ctx, input: VoucherInput): Promise<AdminVoucherDto> {
  const expiresAt = input.expiresOn ? endOfDay(input.expiresOn) : undefined;
  if (expiresAt && Date.parse(expiresAt) < ctx.now().getTime()) {
    throw new HttpError(400, "invalid_input", "Essa data de validade já passou.");
  }
  const base = { label: input.label, maxUses: input.maxUses, expiresAt };
  if (input.code) return voucherDto(ctx, await ctx.store.createVoucher({ ...base, code: input.code }));
  // código gerado: tenta outro na (raríssima) repetição
  for (let attempt = 0; ; attempt++) {
    try {
      return await voucherDto(ctx, await ctx.store.createVoucher({ ...base, code: newVoucherCode() }));
    } catch (error) {
      if (!(error instanceof HttpError && error.code === "voucher_exists") || attempt === 4) throw error;
    }
  }
}

export async function listVouchers(
  ctx: Ctx,
  filter: { q?: string; page: number },
): Promise<{ vouchers: AdminVoucherDto[]; total: number; pageSize: number }> {
  const pageSize = 20;
  const { rows, total } = await ctx.store.listVouchers({
    q: filter.q,
    limit: pageSize,
    offset: (filter.page - 1) * pageSize,
  });
  return { vouchers: await Promise.all(rows.map((v) => voucherDto(ctx, v))), total, pageSize };
}

export async function updateVoucher(ctx: Ctx, id: string, input: VoucherPatchInput): Promise<AdminVoucherDto> {
  const voucher = await ctx.store.getVoucherById(id);
  if (!voucher) throw new HttpError(404, "not_found", "Voucher não encontrado.");
  if (input.maxUses !== undefined && input.maxUses < voucher.uses) {
    throw new HttpError(400, "invalid_input", `Este voucher já foi usado ${voucher.uses} vez(es): o limite não pode ficar abaixo disso.`);
  }
  const updated = await ctx.store.updateVoucher(id, {
    active: input.active,
    label: input.label,
    maxUses: input.maxUses,
    expiresAt: input.expiresOn === undefined ? undefined : input.expiresOn === null ? null : endOfDay(input.expiresOn),
  });
  return voucherDto(ctx, updated);
}
