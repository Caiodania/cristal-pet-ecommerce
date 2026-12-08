// Pedidos: o cliente envia o carrinho; o dono acompanha no painel.
//
// Regras que o servidor impõe (o navegador não decide nenhuma delas):
//  - só quem tem conta faz pedido, e só com prévias da própria conta;
//  - as opções de cada escultura vêm da PRÉVIA gravada, não do que o navegador manda;
//  - o preço é recalculado aqui, a partir do catálogo, e o frete a partir do CEP;
//  - com voucher, as esculturas têm `voucherDiscountPct` de desconto (o frete não);
//  - uma prévia só pode estar em um pedido;
//  - só o dono muda o status, e só por transições permitidas;
//  - o pedido da conta do dono pode sair sem pagamento: já entra confirmado.

import { estimate } from "../../lib/loja/estimativa";
import { shippingFor } from "../../lib/loja/frete";
import { itemConfigOf, productCatalogVersion, sculptureSize } from "../../lib/loja/produtos";
import {
  ORDER_STATUSES,
  canTransition,
  type AdminOrderDto,
  type AdminOrderItemDto,
  type AdminOrderSummaryDto,
  type AdminStatsDto,
  type ModelDto,
  type OrderDto,
  type OrderItemDto,
  type OrderStatus,
} from "../../lib/loja/tipos";
import type { Ctx } from "../context";
import { newOrderCode, randomToken, safeEqual } from "../crypto";
import { HttpError } from "../http";
import type { Customer } from "../validate";
import type { OrderItemRecord, OrderRecord, PreviewRecord, ProfileRecord } from "../store/types";
import { URL_TTL_SECONDS, assertOnSale } from "./previews";
import { isOwner } from "./accounts";
import { downloadNameOf, modelDtoOf, startModel } from "./model";
import { findUsableVoucher } from "./vouchers";
import { canPay, paymentDtoOf } from "./payment-dto";

const MAX_ITEMS = 10;

// ───────── DTOs ─────────

/** Nome do arquivo baixado: CP-7K3M9Q-Thor-foto.jpg (a extensão é a do arquivo guardado). */
function fileNameOf(code: string, petName: string | undefined, kind: "foto" | "previa", path: string): string {
  const extension = path.split(".").pop() ?? "jpg";
  const pet = (petName ?? "escultura").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w-]+/g, "-");
  return `${code}-${pet}-${kind}.${extension}`;
}

async function itemDto(ctx: Ctx, item: OrderItemRecord, preview: PreviewRecord | null): Promise<OrderItemDto> {
  return {
    ...itemConfigOf(item),
    id: item.id,
    unitCents: item.unitCents,
    previewId: preview?.publicId ?? "",
    imageUrl: preview?.imagePath
      ? await ctx.files.signedUrl(preview.imagePath, URL_TTL_SECONDS)
      : undefined,
  };
}

/** Visão do cliente: sem telefone nem notas internas. */
export async function customerOrderDto(ctx: Ctx, order: OrderRecord): Promise<OrderDto> {
  const items = await Promise.all(
    order.items.map(async (item) => itemDto(ctx, item, await ctx.store.getPreviewById(item.previewId))),
  );
  return {
    code: order.code,
    status: order.status,
    createdAt: order.createdAt,
    customerName: order.customerName,
    city: order.city,
    estimateCents: order.estimateCents,
    discountCents: order.discountCents,
    voucherCode: order.voucherCode,
    voucherDiscountCents: order.voucherDiscountCents,
    deliveryMethod: order.deliveryMethod,
    shipping: order.shipping,
    items,
    // notas de uso interno (arquivo 3D etc.) não vão para o cliente: só mudanças de status
    timeline: order.events
      .filter((e) => !e.note?.startsWith("[interno]"))
      .map((e) => ({ status: e.status, at: e.at, note: e.note })),
    payment: paymentDtoOf(order),
    canPay: canPay(ctx, order),
  };
}

export async function adminOrderDto(ctx: Ctx, order: OrderRecord): Promise<AdminOrderDto> {
  const account = order.userId ? await ctx.store.getProfile(order.userId) : null;
  const items: AdminOrderItemDto[] = await Promise.all(
    order.items.map(async (item) => {
      const preview = await ctx.store.getPreviewById(item.previewId);
      const base = await itemDto(ctx, item, preview);
      const size = item.productType !== "quadro" ? sculptureSize(item.sizeId, item.catalogVersion) : undefined;
      const model: ModelDto = preview
        ? await modelDtoOf(ctx, preview, downloadNameOf(order.code, item.petName))
        : { status: "none" };
      return {
        ...base,
        model,
        heightCm: size?.cm ?? null,
        photoUrl: preview?.photoPath
          ? await ctx.files.signedUrl(preview.photoPath, URL_TTL_SECONDS)
          : undefined,
        photoDownloadUrl: preview?.photoPath
          ? await ctx.files.signedUrl(preview.photoPath, URL_TTL_SECONDS, {
              downloadName: fileNameOf(order.code, item.petName, "foto", preview.photoPath),
            })
          : undefined,
        imageDownloadUrl: preview?.imagePath
          ? await ctx.files.signedUrl(preview.imagePath, URL_TTL_SECONDS, {
              downloadName: fileNameOf(order.code, item.petName, "previa", preview.imagePath),
            })
          : undefined,
      };
    }),
  );
  return {
    id: order.id,
    accountEmail: account?.email,
    code: order.code,
    status: order.status,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    city: order.city,
    deliveryMethod: order.deliveryMethod,
    address: order.shippingAddress,
    shipping: order.shipping,
    notes: order.notes,
    adminNotes: order.adminNotes,
    estimateCents: order.estimateCents,
    discountCents: order.discountCents,
    voucherCode: order.voucherCode,
    voucherDiscountCents: order.voucherDiscountCents,
    items,
    timeline: order.events.map((e) => ({ status: e.status, at: e.at, note: e.note })),
    payment: paymentDtoOf(order),
    paymentId: order.paymentId,
    canPay: canPay(ctx, order),
  };
}

// ───────── Cliente ─────────

/** O recado na linha do tempo do pedido que o dono fez sem pagamento. */
export const OWNER_ORDER_NOTE = "Pedido registrado pela loja, sem pagamento pelo site.";

export async function createOrder(
  ctx: Ctx,
  input: {
    user: ProfileRecord;
    previewIds: string[];
    customer: Customer;
    voucherCode?: string;
    /** Só vale para a conta do dono: o pedido já entra confirmado, sem pagamento. */
    skipPayment?: boolean;
  },
): Promise<{ order: OrderDto; token: string }> {
  const skipPayment = input.skipPayment === true && isOwner(ctx, input.user);
  const ids = [...new Set(input.previewIds)];
  if (ids.length === 0) throw new HttpError(400, "invalid_input", "O carrinho está vazio.");
  if (ids.length > MAX_ITEMS) throw new HttpError(400, "invalid_input", `No máximo ${MAX_ITEMS} itens por pedido.`);

  const previews: PreviewRecord[] = [];
  for (const id of ids) {
    const preview = await ctx.store.getPreview(id);
    if (!preview || preview.userId !== input.user.id) {
      throw new HttpError(404, "preview_not_found", "Um dos itens do carrinho não foi encontrado. Gere a prévia de novo.");
    }
    if (preview.status !== "ready") {
      throw new HttpError(409, "preview_not_ready", "Uma das prévias ainda não está pronta.");
    }
    if (await ctx.store.findOrderIdByPreview(preview.id)) {
      throw new HttpError(409, "preview_used", "Um dos itens já está em outro pedido.");
    }
    assertOnSale(ctx, preview.options);
    previews.push(preview);
  }

  // O voucher é conferido aqui (para o preço) e de novo ao gravar, na mesma transação do pedido.
  const voucher = input.voucherCode ? await findUsableVoucher(ctx, input.user, input.voucherCode) : null;
  if (voucher && !previews.some((p) => p.options.productType !== "quadro")) {
    throw new HttpError(400, "voucher_no_sculpture", "O voucher vale desconto nas esculturas: adicione uma escultura ao carrinho.");
  }

  // O preço sai do catálogo, a partir das opções gravadas na prévia, e o frete da tabela, pelo CEP.
  const estimated = estimate(previews.map((p) => p.options), undefined, undefined, { voucher: !!voucher });
  const shipping = shippingFor(input.customer.delivery, input.customer.address?.cep) ?? undefined;
  const token = randomToken(24);

  let order: OrderRecord | undefined;
  for (let attempt = 0; attempt < 5 && !order; attempt++) {
    try {
      order = await ctx.store.createOrder({
        code: newOrderCode(),
        userId: input.user.id,
        viewToken: token,
        customerName: input.customer.name,
        customerPhone: input.customer.phone,
        // a cidade da lista do painel vem do endereço (entrega) ou do que o cliente informou (retirada)
        city: input.customer.address?.city ?? input.customer.city,
        deliveryMethod: input.customer.delivery,
        shippingAddress: input.customer.address,
        shipping,
        notes: input.customer.notes,
        // o total a pagar já leva o frete (quadro "a combinar" continua sem total)
        estimateCents: estimated.totalCents === null ? null : estimated.totalCents + (shipping?.cents ?? 0),
        discountCents: estimated.discountCents,
        voucherId: voucher?.id,
        voucherCode: voucher?.code,
        voucherDiscountCents: estimated.voucherDiscountCents,
        consentAt: ctx.now().toISOString(),
        items: previews.map((p, i) => ({
          ...itemConfigOf(p.options),
          previewId: p.id,
          unitCents: estimated.unitCents[i],
          catalogVersion: productCatalogVersion(p.options),
        })),
      });
    } catch (error) {
      // código repetido (muito raro): tenta outro. Qualquer outro erro sobe.
      if (!(error instanceof HttpError && error.code === "conflict") || attempt === 4) throw error;
    }
  }
  if (!order) throw new HttpError(500, "internal", "Não foi possível criar o pedido.");

  if (skipPayment) {
    // o dono não paga a própria loja: o pedido vai direto para "Confirmado" (pronto para produzir)
    order = await ctx.store.updateOrder(order.id, { status: "confirmed" }, { status: "confirmed", note: OWNER_ORDER_NOTE });
  }
  if (ctx.config.modelAuto === "order" || (skipPayment && ctx.config.modelAuto === "confirmed")) {
    await autoStartModels(ctx, order);
  }
  return { order: await customerOrderDto(ctx, order), token };
}

/** O pedido do link do cliente (código + token). */
export async function loadCustomerOrder(ctx: Ctx, code: string, token: string): Promise<OrderRecord> {
  const order = await ctx.store.getOrderByCode(code.toUpperCase());
  // mesma resposta para "não existe" e "token errado": não revela quais códigos existem
  if (!order || !safeEqual(order.viewToken, token)) {
    throw new HttpError(404, "not_found", "Pedido não encontrado. Confira o link ou o código.");
  }
  return order;
}

export async function getOrderForCustomer(ctx: Ctx, code: string, token: string): Promise<OrderDto> {
  return customerOrderDto(ctx, await loadCustomerOrder(ctx, code, token));
}

// ───────── Dono ─────────

export async function listOrders(
  ctx: Ctx,
  filter: { status?: OrderStatus; q?: string; page: number },
): Promise<{ orders: AdminOrderSummaryDto[]; total: number; pageSize: number }> {
  const pageSize = 20;
  const { rows, total } = await ctx.store.listOrders({
    status: filter.status,
    q: filter.q,
    limit: pageSize,
    offset: (filter.page - 1) * pageSize,
  });
  // TODO(escala): cada linha busca a prévia para a miniatura (N consultas). Com
  // centenas de pedidos por página, trocar por uma consulta única.
  const orders = await Promise.all(
    rows.map(async (o): Promise<AdminOrderSummaryDto> => {
      const previews = await Promise.all(o.items.map((i) => ctx.store.getPreviewById(i.previewId)));
      const first = previews[0];
      return {
        id: o.id,
        code: o.code,
        status: o.status,
        createdAt: o.createdAt,
        customerName: o.customerName,
        city: o.city,
        cityState: o.shippingAddress ? `${o.shippingAddress.city} - ${o.shippingAddress.state}` : undefined,
        deliveryMethod: o.deliveryMethod,
        itemCount: o.items.length,
        items: o.items.map(itemConfigOf),
        sculptureCount: o.items.filter((i) => i.productType !== "quadro").length,
        portraitCount: o.items.filter((i) => i.productType === "quadro").length,
        modelsReady: previews.filter((p) => p?.options.productType !== "quadro" && p?.modelStatus === "ready").length,
        modelsRunning: previews.filter((p) => p?.options.productType !== "quadro" && (p?.modelStatus === "processing" || p?.modelStatus === "queued")).length,
        estimateCents: o.estimateCents,
        voucherCode: o.voucherCode,
        paymentStatus: o.paymentStatus,
        thumbUrl: first?.imagePath ? await ctx.files.signedUrl(first.imagePath, URL_TTL_SECONDS) : undefined,
      };
    }),
  );
  return { orders, total, pageSize };
}

export async function getOrderAdmin(ctx: Ctx, id: string): Promise<AdminOrderDto> {
  const order = await ctx.store.getOrderById(id);
  if (!order) throw new HttpError(404, "not_found", "Pedido não encontrado.");
  return adminOrderDto(ctx, order);
}

export async function adminStats(ctx: Ctx): Promise<AdminStatsDto> {
  const byStatus = await ctx.store.countOrdersByStatus();
  return { byStatus, total: ORDER_STATUSES.reduce((sum, s) => sum + byStatus[s], 0) };
}

export async function updateOrderAdmin(
  ctx: Ctx,
  id: string,
  input: { status?: OrderStatus; adminNotes?: string | null; note?: string },
): Promise<AdminOrderDto> {
  const order = await ctx.store.getOrderById(id);
  if (!order) throw new HttpError(404, "not_found", "Pedido não encontrado.");

  let event: { status: OrderStatus; note?: string } | undefined;
  if (input.status && input.status !== order.status) {
    if (!canTransition(order.status, input.status)) {
      throw new HttpError(409, "invalid_transition", `Não dá para ir de "${order.status}" para "${input.status}".`);
    }
    event = { status: input.status, note: input.note };
  }

  const updated = await ctx.store.updateOrder(
    id,
    { status: input.status, adminNotes: input.adminNotes },
    event,
  );
  if (input.status === "confirmed" && ctx.config.modelAuto === "confirmed") {
    await autoStartModels(ctx, updated);
  }
  return adminOrderDto(ctx, (await ctx.store.getOrderById(id)) ?? updated);
}

/** Dispara o arquivo 3D de todos os itens; um erro num item não derruba o pedido. */
export async function autoStartModels(ctx: Ctx, order: OrderRecord) {
  for (const item of order.items) {
    if (item.productType === "quadro") continue;
    try {
      await startModel(ctx, order.id, item.id);
    } catch (error) {
      console.error(`[orders] arquivo 3D automático falhou (${order.code}):`, error);
    }
  }
}
