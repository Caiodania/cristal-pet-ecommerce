// Contrato do armazenamento de dados. Duas implementações: `memory` (testes e
// desenvolvimento) e `supabase` (produção). O resto do servidor só conhece
// esta interface, então trocar de banco é trocar um arquivo.

import type {
  Address,
  DeliveryMethod,
  ItemConfig,
  ModelStatus,
  OrderStatus,
  PaymentStatus,
  PreviewStatus,
  Shipping,
  VoucherFilter,
} from "../../lib/loja/tipos";
import { HttpError } from "../http";

/** A conta de um cliente (o login em si vive no Supabase Auth; aqui ficam os dados da loja). */
export type ProfileRecord = {
  /** O mesmo id do usuário no Supabase Auth. */
  id: string;
  email: string;
  name?: string;
  /** Prévias extras que o dono liberou para esta conta (somam ao limite padrão). */
  bonusPreviews: number;
  createdAt: string;
  lastLoginAt?: string;
};

/** Sessão de login do cliente. O cookie leva o token; aqui só fica o hash dele. */
export type SessionRecord = {
  tokenHash: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
};

/** A conta já usou todas as prévias a que tem direito. */
export class QuotaExceededError extends Error {
  constructor(
    public used: number,
    public limit: number,
  ) {
    super("quota_exceeded");
  }
}

export type PreviewRecord = {
  id: string;
  /** Id opaco usado nas URLs e no polling (imprevisível). */
  publicId: string;
  /** Dono da prévia (a conta que a gerou). */
  userId: string;
  /** Hash do IP (nunca o IP) para a cota por rede. */
  ipHash: string;
  status: PreviewStatus;
  options: ItemConfig;

  photoPath?: string;
  photoContentType?: string;

  // Etapa 1: imagem da escultura (IA de imagem)
  imageProvider: string;
  imageJobId?: string;
  imagePath?: string;
  imageContentType?: string;
  imageCostCents: number;
  startedAt?: string;
  errorCode?: string;
  errorMessage?: string;

  // Etapa 2: arquivo de impressão (IA de imagem → 3D)
  modelStatus: ModelStatus;
  modelProvider?: string;
  modelJobId?: string;
  stlPath?: string;
  glbPath?: string;
  modelError?: string;
  modelCostCents: number;

  createdAt: string;
  expiresAt: string;
};

export type OrderItemRecord = ItemConfig & {
  id: string;
  previewId: string;
  unitCents: number | null;
  catalogVersion: string;
};

export type OrderEventRecord = {
  status: OrderStatus;
  at: string;
  note?: string;
};

export type OrderRecord = {
  id: string;
  code: string;
  /** Conta que fez o pedido. */
  userId?: string;
  /** Token longo que vai no link do cliente; prova que ele é o dono do pedido. */
  viewToken: string;
  status: OrderStatus;
  customerName?: string;
  customerPhone?: string;
  city?: string;
  /** Como o cliente quer receber, e o endereço (só na entrega). */
  deliveryMethod?: DeliveryMethod;
  shippingAddress?: Address;
  /** Frete cobrado na entrega (já somado em `estimateCents`). No Postgres fica dentro de shipping_address. */
  shipping?: Shipping;
  notes?: string;
  adminNotes?: string;
  estimateCents: number | null;
  /** Desconto da promoção da 2ª escultura. */
  discountCents: number;
  /** Voucher usado no pedido. */
  voucherId?: string;
  voucherCode?: string;
  /** Desconto do voucher (0 nos pedidos antigos, em que o voucher era a escultura Mini). */
  voucherDiscountCents: number;
  consentAt: string;
  createdAt: string;
  updatedAt: string;
  items: OrderItemRecord[];
  events: OrderEventRecord[];
} & Partial<OrderPayment>;

/** O último pagamento conhecido do pedido (sempre conferido no provedor). */
export type OrderPayment = {
  paymentProvider: string;
  /** Número do pagamento no provedor. */
  paymentId: string;
  paymentStatus: PaymentStatus;
  paymentStatusDetail?: string;
  paymentMethod?: string;
  paymentInstallments?: number;
  paidCents: number;
  paidAt?: string;
};

export type NewPreview = Omit<
  PreviewRecord,
  "id" | "createdAt" | "expiresAt" | "imageCostCents" | "modelCostCents" | "modelStatus" | "status"
>;

export type ProfileListFilter = {
  /** Busca por e-mail ou nome. */
  q?: string;
  limit: number;
  offset: number;
};

export type ProfileWithUsage = ProfileRecord & { previewsUsed: number; orderCount: number };

export type NewOrder = Omit<
  OrderRecord,
  "id" | "createdAt" | "updatedAt" | "events" | "items" | "status"
> & {
  items: (ItemConfig & Omit<OrderItemRecord, keyof ItemConfig | "id">)[];
};

// ───────── Vouchers ─────────

/** Presente do dono: um código que vale `voucherDiscountPct` de desconto nas esculturas de um pedido. */
export type VoucherRecord = {
  id: string;
  /** Maiúsculas, números e hífen (único). */
  code: string;
  /** Para quem ou por quê (só o dono vê). */
  label?: string;
  /** Quantos pedidos podem usar; cada conta usa uma vez só. */
  maxUses: number;
  uses: number;
  expiresAt?: string;
  active: boolean;
  /** Para quem o dono entregou (só ele vê) e quando marcou como entregue. */
  deliveredTo?: string;
  deliveredAt?: string;
  createdAt: string;
  updatedAt: string;
};

export type NewVoucher = Pick<VoucherRecord, "code" | "label" | "maxUses" | "expiresAt">;

/** As listas do painel (lib/loja/tipos.ts, VOUCHER_FILTERS). Os dois armazenamentos seguem esta regra. */
export function matchesVoucherFilter(v: VoucherRecord, filter: VoucherFilter, nowMs: number): boolean {
  const expired = !!v.expiresAt && Date.parse(v.expiresAt) < nowMs;
  const usable = v.active && v.uses < v.maxUses && !expired;
  switch (filter) {
    case "to_deliver":
      return usable && !v.deliveredAt;
    case "delivered":
      return usable && !!v.deliveredAt;
    case "used":
      return v.uses > 0;
    case "inactive":
      return !v.active || expired;
    case "all":
      return true;
  }
}

export type VoucherListFilter = {
  /** Código, motivo ou para quem foi entregue. */
  q?: string;
  status: VoucherFilter;
  /** "Agora", para a validade (ISO). */
  now: string;
};

/** O que o dono pode mudar depois de criar (o código, não: ele já foi divulgado). */
export type VoucherPatch = {
  active?: boolean;
  label?: string | null;
  maxUses?: number;
  expiresAt?: string | null;
  deliveredTo?: string | null;
  deliveredAt?: string | null;
};

export type VoucherRedemptionRecord = {
  voucherId: string;
  orderId: string;
  orderCode: string;
  userId?: string;
  at: string;
};

export type VoucherErrorCode =
  | "voucher_invalid"
  | "voucher_expired"
  | "voucher_used_up"
  | "voucher_already_used"
  | "voucher_item_mismatch";

const VOUCHER_MESSAGES: Record<VoucherErrorCode, string> = {
  voucher_invalid: "Voucher não encontrado. Confira o código.",
  voucher_expired: "Este voucher venceu.",
  voucher_used_up: "Este voucher já foi usado.",
  voucher_already_used: "Você já usou este voucher em outro pedido.",
  // o pedido trouxe um item no tamanho da antiga Mini do voucher (não existe mais)
  voucher_item_mismatch: "Um dos itens do pedido não está mais disponível. Atualize o carrinho e tente de novo.",
};

/** A mesma resposta nos dois armazenamentos (e no carrinho, antes do pedido). */
export const voucherError = (code: VoucherErrorCode) =>
  new HttpError(code === "voucher_invalid" ? 404 : code === "voucher_item_mismatch" ? 400 : 409, code, VOUCHER_MESSAGES[code]);

export const isVoucherErrorCode = (code: string): code is VoucherErrorCode => code in VOUCHER_MESSAGES;

export type OrderListFilter = {
  status?: OrderStatus;
  /** Busca por código, nome, cidade ou telefone. */
  q?: string;
  limit: number;
  offset: number;
};

export interface Store {
  readonly kind: "memory" | "supabase";

  // Contas
  /** Cria a conta ou atualiza e-mail e nome (login e cadastro chamam). */
  upsertProfile(input: { id: string; email: string; name?: string }): Promise<ProfileRecord>;
  getProfile(id: string): Promise<ProfileRecord | null>;
  touchLogin(id: string): Promise<void>;
  setBonusPreviews(id: string, bonus: number): Promise<ProfileRecord>;
  listProfiles(filter: ProfileListFilter): Promise<{ rows: ProfileWithUsage[]; total: number }>;

  // Sessões de login
  createSession(session: SessionRecord): Promise<void>;
  getSession(tokenHash: string): Promise<SessionRecord | null>;
  deleteSession(tokenHash: string): Promise<void>;
  /** Encerra todas as sessões de uma conta (troca de senha). */
  deleteUserSessions(userId: string): Promise<void>;
  /** Apaga as sessões vencidas (limpeza); devolve quantas. */
  deleteExpiredSessions(): Promise<number>;

  // Prévias
  /**
   * Cria a prévia SE a conta ainda tem direito a mais uma, tudo de uma vez (no
   * Postgres, numa transação com a conta travada: duas chamadas ao mesmo tempo
   * não passam do limite). Lança QuotaExceededError quando acabou.
   * `limit` é o limite padrão; o bônus da conta soma a ele.
   */
  reservePreview(input: NewPreview, limit: number): Promise<PreviewRecord>;
  /** Reserva a tentativa/custo antes de chamar a IA, sem corrida entre Functions. */
  claimPreviewGeneration(publicId: string, input: {
    provider: string;
    estimatedCostCents: number;
    dailyBudgetCents: number;
    accountLimit: number;
  }): Promise<PreviewRecord>;
  /** Prévias que contam na cota: prontas, em geração, expiradas e as recém-criadas (< 1 h) que ainda esperam a foto. */
  countUserPreviews(userId: string): Promise<number>;
  getPreview(publicId: string): Promise<PreviewRecord | null>;
  getPreviewById(id: string): Promise<PreviewRecord | null>;
  updatePreview(publicId: string, patch: Partial<PreviewRecord>): Promise<PreviewRecord>;
  /** Prévias criadas desde `since`, para o limite diário por rede. */
  countPreviews(filter: { ipHash: string; since: Date }): Promise<number>;
  /** Soma conservadora de IA das prévias criadas ou reiniciadas desde `since`. */
  sumCosts(since: Date): Promise<number>;

  // Pedidos
  createOrder(input: NewOrder): Promise<OrderRecord>;
  getOrderByCode(code: string): Promise<OrderRecord | null>;
  getOrderById(id: string): Promise<OrderRecord | null>;
  listOrders(filter: OrderListFilter): Promise<{ rows: OrderRecord[]; total: number }>;
  /** Pedidos de uma conta, do mais novo para o mais antigo. */
  listOrdersByUser(userId: string): Promise<OrderRecord[]>;
  countOrdersByStatus(): Promise<Record<OrderStatus, number>>;
  updateOrder(
    id: string,
    patch: { status?: OrderStatus; adminNotes?: string | null },
    event?: { status: OrderStatus; note?: string },
  ): Promise<OrderRecord>;
  /** Registra um evento na linha do tempo sem mudar o status. */
  addOrderEvent(id: string, event: { status: OrderStatus; note?: string }): Promise<OrderRecord>;
  /**
   * Grava o pagamento do pedido. Com `confirmNote`, o pedido passa de "new" para
   * "confirmed" (com o evento) SE ainda estiver em "new", de uma vez: o aviso do
   * provedor e a volta do cliente podem chegar juntos, e só um confirma.
   * `event` é uma anotação extra na linha do tempo (sem mudar o status).
   * Devolve o pedido e se ele foi confirmado agora.
   */
  updateOrderPayment(
    id: string,
    payment: OrderPayment,
    opts?: { confirmNote?: string; event?: { status: OrderStatus; note?: string } },
  ): Promise<{ order: OrderRecord; confirmed: boolean }>;
  /** Id do pedido que já usa esta prévia, se houver. */
  findOrderIdByPreview(previewId: string): Promise<string | null>;

  // Vouchers. O uso acontece dentro de createOrder (`voucherId`), de uma vez: confere
  // ativo, validade, usos e "uma vez por conta", grava o pedido e conta o uso. Recusa
  // com voucherError(...).
  /** Código repetido → HttpError 409 `voucher_exists`. */
  createVoucher(input: NewVoucher): Promise<VoucherRecord>;
  getVoucherByCode(code: string): Promise<VoucherRecord | null>;
  getVoucherById(id: string): Promise<VoucherRecord | null>;
  /** Do mais novo para o mais antigo; busca por código ou rótulo. */
  /** Vários de uma vez (lote), tudo ou nada: um código repetido → 409 `voucher_exists` e nenhum é criado. */
  createVouchers(inputs: NewVoucher[]): Promise<VoucherRecord[]>;
  listVouchers(filter: VoucherListFilter & { limit: number; offset: number }): Promise<{ rows: VoucherRecord[]; total: number }>;
  /** Quantos há em cada lista (com a mesma busca), para as abas do painel. */
  countVouchers(filter: Omit<VoucherListFilter, "status">): Promise<Record<VoucherFilter, number>>;
  updateVoucher(id: string, patch: VoucherPatch): Promise<VoucherRecord>;
  /** Pedidos que usaram o voucher, do mais novo para o mais antigo. */
  listVoucherRedemptions(voucherId: string): Promise<VoucherRedemptionRecord[]>;
  hasRedeemedVoucher(voucherId: string, userId: string): Promise<boolean>;
}
