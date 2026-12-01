// O pagamento do pedido como o site mostra (cliente e dono). Arquivo separado
// de payments.ts para orders.ts poder usar sem importar o serviço inteiro.

import type { PaymentDto } from "../../lib/loja/tipos";
import type { Ctx } from "../context";
import type { OrderRecord } from "../store/types";

export function paymentDtoOf(order: OrderRecord): PaymentDto | undefined {
  if (!order.paymentStatus) return undefined;
  return {
    status: order.paymentStatus,
    method: order.paymentMethod,
    installments: order.paymentInstallments,
    paidCents: order.paidCents,
    paidAt: order.paidAt,
  };
}

/**
 * O site pode abrir o pagamento deste pedido agora? Só com o pagamento ligado,
 * um total acima de zero (quadros "a combinar" e o pedido só de voucher, não),
 * o pedido ainda em "new" (confirmado à mão = já pago por fora) e sem um
 * pagamento aprovado ou em análise.
 */
export function canPay(ctx: Ctx, order: OrderRecord): boolean {
  if (!ctx.payments) return false;
  if (order.status !== "new") return false;
  if (order.estimateCents === null || order.estimateCents <= 0) return false;
  return order.paymentStatus !== "approved" && order.paymentStatus !== "in_process";
}
