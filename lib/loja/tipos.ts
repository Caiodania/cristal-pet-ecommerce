// Tipos compartilhados entre o site (navegador) e o servidor (Netlify Functions).
// Só imports relativos e nenhuma API de navegador: o servidor importa este arquivo.

export type ProductType = "escultura" | "quadro";

/** Sem productType é uma escultura antiga, preservada por compatibilidade. */
export type SculptureConfig = {
  productType?: "escultura";
  sizeId: string;
  poseId: string;
  colorId: string;
  styleId?: never;
  frameId?: never;
  petName?: string;
};

/** Quadro impresso por um parceiro; nunca passa pelo provedor de modelos 3D. */
export type PortraitConfig = {
  productType: "quadro";
  sizeId: string;
  styleId: string;
  frameId: string;
  poseId?: never;
  colorId?: never;
  petName?: string;
};

export type ItemConfig = SculptureConfig | PortraitConfig;

// ───────── Prévia (etapa 1 da IA: foto → imagem da escultura) ─────────

export type PreviewStatus =
  | "queued" // criada, esperando a foto
  | "generating" // a IA está gerando a imagem
  | "ready" // imagem pronta
  | "failed" // erro do provedor
  | "rejected" // foto recusada (sem pet, vários pets, imprópria…)
  | "expired";

// ───────── Arquivo de impressão (etapa 2: imagem → modelo 3D pronto) ─────────

export type ModelStatus = "none" | "queued" | "processing" | "ready" | "failed";

// ───────── Entrega ─────────

/** Como o cliente recebe: em casa (entrega ou envio) ou retirando com a loja. */
export type DeliveryMethod = "entrega" | "retirada";

export const DELIVERY_LABEL: Record<DeliveryMethod, string> = {
  entrega: "Entrega no endereço",
  retirada: "Retirada com a loja",
};

export type Address = {
  /** Só os 8 dígitos. */
  cep: string;
  street: string;
  number: string;
  complement?: string;
  neighborhood: string;
  city: string;
  /** Sigla da UF (SP). */
  state: string;
};

/**
 * O frete do pedido, calculado pelo CEP na hora do pedido (tabela em
 * content/frete.ts). Fica gravado com o rótulo e o valor daquele dia: mudar a
 * tabela depois não muda pedidos antigos.
 */
export type Shipping = {
  /** Id da faixa da tabela (local, sp, sul-sudeste, brasil). */
  zoneId: string;
  /** Como aparece para o cliente: "Estado de São Paulo". */
  label: string;
  cents: number;
};

export const BR_STATES = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA",
  "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
] as const;

export const formatCep = (cep: string) => cep.replace(/^(\d{5})(\d{3})$/, "$1-$2");

/** O endereço como vai na etiqueta (várias linhas). */
export const formatAddress = (a: Address) =>
  [
    `${a.street}, ${a.number}${a.complement ? ` - ${a.complement}` : ""}`,
    a.neighborhood,
    `${a.city} - ${a.state}`,
    `CEP ${formatCep(a.cep)}`,
  ].join("\n");

/** (19) 99999-1234 a partir dos dígitos guardados (com ou sem o 55 do Brasil). */
export function formatPhone(phone: string): string {
  let digits = phone.replace(/\D/g, "");
  if (digits.length > 11 && digits.startsWith("55")) digits = digits.slice(2);
  if (digits.length === 11) return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  if (digits.length === 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  return phone;
}

// ───────── Pedido ─────────

export type OrderStatus =
  | "new" // enviado pelo cliente
  | "confirmed" // combinado (e pago) no WhatsApp
  | "in_production" // impressão 3D ou produção do quadro pelo parceiro
  | "ready" // pronto para entregar
  | "delivered"
  | "canceled";

export const ORDER_STATUSES: OrderStatus[] = [
  "new",
  "confirmed",
  "in_production",
  "ready",
  "delivered",
  "canceled",
];

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  new: "Novo",
  confirmed: "Confirmado",
  in_production: "Em produção",
  ready: "Pronto",
  delivered: "Entregue",
  canceled: "Cancelado",
};

/** Quem o cliente vê: "Novo" soa a coisa do dono; para ele é "Recebido". */
export const ORDER_STATUS_LABEL_CUSTOMER: Record<OrderStatus, string> = {
  new: "Pedido recebido",
  confirmed: "Pedido confirmado",
  in_production: "Em produção",
  ready: "Pronto para entrega",
  delivered: "Entregue",
  canceled: "Cancelado",
};

/** Para quais status cada um pode ir. Só o dono muda o status. */
export const ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  new: ["confirmed", "canceled"],
  confirmed: ["in_production", "canceled"],
  in_production: ["ready", "canceled"],
  ready: ["delivered", "canceled"],
  delivered: [],
  canceled: ["new"], // reabrir
};

export const canTransition = (from: OrderStatus, to: OrderStatus) =>
  ORDER_TRANSITIONS[from].includes(to);

// ───────── Pagamento (Mercado Pago) ─────────

/**
 * Situação do pagamento, como o Mercado Pago informa (resumida):
 * pending = Pix gerado e ainda não pago; in_process = em análise (cartão);
 * approved = pago; rejected/cancelled = não aprovado; refunded = devolvido;
 * charged_back = contestado pelo comprador no cartão.
 */
export type PaymentStatus =
  | "pending"
  | "in_process"
  | "approved"
  | "rejected"
  | "cancelled"
  | "refunded"
  | "charged_back";

export const PAYMENT_STATUSES: PaymentStatus[] = [
  "pending",
  "in_process",
  "approved",
  "rejected",
  "cancelled",
  "refunded",
  "charged_back",
];

export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  pending: "Aguardando pagamento",
  in_process: "Pagamento em análise",
  approved: "Pago",
  rejected: "Pagamento recusado",
  cancelled: "Pagamento cancelado",
  refunded: "Pagamento devolvido",
  charged_back: "Pagamento contestado",
};

/** Como o cliente pagou (o que o Mercado Pago informa). */
export const PAYMENT_METHOD_LABEL: Record<string, string> = {
  pix: "Pix",
  credit_card: "cartão de crédito",
  debit_card: "cartão de débito",
  account_money: "saldo do Mercado Pago",
  ticket: "boleto",
  bank_transfer: "transferência",
};

export const paymentMethodLabel = (method: string | undefined) =>
  method ? (PAYMENT_METHOD_LABEL[method] ?? method.replace(/_/g, " ")) : undefined;

/** O pagamento do pedido, como o cliente e o dono veem. */
export type PaymentDto = {
  status: PaymentStatus;
  /** pix, credit_card, debit_card, account_money… */
  method?: string;
  installments?: number;
  /** Quanto o Mercado Pago recebeu (pode diferir do total se algo der errado). */
  paidCents?: number;
  /** Quando foi aprovado. */
  paidAt?: string;
};

// ───────── DTOs (o que a API devolve) ─────────

export type PreviewDto = {
  id: string;
  status: PreviewStatus;
  options: ItemConfig;
  /** URL temporária da imagem da escultura (quando pronta). */
  imageUrl?: string;
  /** Código curto do problema, quando falhou ou foi recusada. */
  errorCode?: string;
  errorMessage?: string;
  /** Quantas prévias ainda restam nesta conta. */
  remaining?: number;
};

// ───────── Conta do cliente ─────────

export type AccountDto = {
  id: string;
  email: string;
  name?: string;
  emailVerified: boolean;
  /** Só existe (e vale true) para a conta do dono: o site mostra o atalho do painel. */
  isAdmin?: true;
};

/** Cota de prévias da conta (o limite padrão mais o que o dono liberou). */
export type QuotaDto = {
  limit: number;
  used: number;
  remaining: number;
  /** Só na conta do dono: prévias sem limite (o site não mostra contagem). */
  unlimited?: true;
};

/** `GET /api/auth/me`: quem está logado (ou ninguém) e a cota. */
export type SessionDto = {
  user: AccountDto | null;
  quota?: QuotaDto;
};

/** Resposta de cadastro e de login. `needsVerification`: falta confirmar o e-mail. */
export type AuthResultDto = {
  user: AccountDto | null;
  quota?: QuotaDto;
  needsVerification: boolean;
};

/** Pedido na lista de "Meus pedidos" da conta (leva o token do link de acompanhamento). */
export type MyOrderDto = {
  code: string;
  token: string;
  status: OrderStatus;
  createdAt: string;
  itemCount: number;
  estimateCents: number | null;
  paymentStatus?: PaymentStatus;
};

export type AdminUserDto = {
  id: string;
  email: string;
  name?: string;
  createdAt: string;
  lastLoginAt?: string;
  previewsUsed: number;
  /** Limite padrão + bônus. */
  previewsLimit: number;
  bonusPreviews: number;
  orderCount: number;
  /** A conta do dono (ADMIN_EMAILS): prévias sem limite. */
  owner?: true;
};

export type OrderEventDto = {
  status: OrderStatus;
  at: string;
  note?: string;
};

export type OrderItemDto = ItemConfig & {
  id: string;
  /** Preço unitário estimado; null = a combinar. */
  unitCents: number | null;
  previewId: string;
  imageUrl?: string;
};

/** Visão do cliente: sem telefone, sem notas internas. */
export type OrderDto = {
  code: string;
  status: OrderStatus;
  createdAt: string;
  customerName?: string;
  city?: string;
  /** Total a pagar, já com o frete; null = valor a combinar (quadros sem preço). */
  estimateCents: number | null;
  /** Desconto da promoção (a partir da 2ª escultura). */
  discountCents: number;
  /** Voucher usado no pedido. */
  voucherCode?: string;
  /**
   * Desconto do voucher (já descontado em `estimateCents`). 0 nos pedidos de
   * antes de 07/12/2026, quando o voucher dava a escultura Mini (item "mini").
   */
  voucherDiscountCents: number;
  /** Entrega ou retirada. */
  deliveryMethod?: DeliveryMethod;
  /** Frete da entrega (ausente na retirada e nos pedidos de antes do frete no site). */
  shipping?: Shipping;
  items: OrderItemDto[];
  timeline: OrderEventDto[];
  /** O último pagamento conhecido (ausente = ainda não pagou nem tentou). */
  payment?: PaymentDto;
  /** O site pode abrir o pagamento agora (pagamento ligado, total acima de zero, ainda não pago). */
  canPay: boolean;
};

/** Em que face da base o nome do pet vai gravado no arquivo 3D. */
export type NameSide = "frente" | "lateral-esq" | "lateral-dir" | "tras";

export const NAME_SIDES: readonly NameSide[] = ["frente", "lateral-esq", "lateral-dir", "tras"];

export const NAME_SIDE_LABEL: Record<NameSide, string> = {
  frente: "Na frente (para onde o pet olha)",
  "lateral-esq": "Na lateral, com a cabeça do pet à esquerda",
  "lateral-dir": "Na lateral, com a cabeça do pet à direita",
  tras: "Atrás",
};

/**
 * O nome na base do arquivo 3D. gravado: está no STL; manual: não deu para
 * gravar (o dono acrescenta no fatiador); nenhum: o dono tirou; pendente:
 * arquivo gerado antes da gravação automática.
 */
export type ModelNameDto = {
  /** O nome como sai na base (maiúsculas). */
  text: string;
  state: "gravado" | "manual" | "nenhum" | "pendente";
  side?: NameSide;
  /** Altura das letras, em mm. */
  letterMm?: number;
  /** Por que não deu para gravar (estado manual). */
  problem?: string;
  /** Letras que a fonte não tem e ficaram de fora. */
  dropped?: string[];
};

export type ModelDto = {
  status: ModelStatus;
  /** O nome do pet na base (só para escultura com nome e arquivo pronto). */
  name?: ModelNameDto;
  errorMessage?: string;
  /** Andamento de 0 a 100 enquanto gera, quando o provedor informa. */
  progress?: number;
  /** Nome do provedor que gerou (ou está gerando) o arquivo. */
  provider?: string;
  /** Custo acumulado em centavos (todas as tentativas). */
  costCents?: number;
  /** Link temporário do STL, quando pronto (só no painel do dono). */
  stlUrl?: string;
};

export type AdminOrderItemDto = OrderItemDto & {
  photoUrl?: string;
  /** Links que baixam a foto original e a prévia com um nome de arquivo bom (CP-XXXXXX-nome-foto.jpg). */
  photoDownloadUrl?: string;
  imageDownloadUrl?: string;
  model: ModelDto;
  heightCm: number | null;
};

/** Visão do dono: tudo. */
export type AdminOrderDto = Omit<OrderDto, "items"> & {
  id: string;
  /** E-mail da conta que fez o pedido. */
  accountEmail?: string;
  customerPhone?: string;
  /** Como o cliente quer receber, e o endereço (só na entrega). */
  deliveryMethod?: DeliveryMethod;
  address?: Address;
  notes?: string;
  adminNotes?: string;
  items: AdminOrderItemDto[];
  updatedAt: string;
  /** Número do pagamento no Mercado Pago (para achar na conta dele). */
  paymentId?: string;
};

export type AdminOrderSummaryDto = {
  id: string;
  code: string;
  status: OrderStatus;
  createdAt: string;
  customerName?: string;
  city?: string;
  /** "Indaiatuba - SP" na entrega; vazio na retirada. */
  cityState?: string;
  deliveryMethod?: DeliveryMethod;
  itemCount: number;
  /** As escolhas de cada item (cor, tamanho, tipo, nome): a lista mostra o que produzir. */
  items: ItemConfig[];
  sculptureCount: number;
  portraitCount: number;
  /** Quantos itens já têm o arquivo 3D pronto (e quantos estão sendo gerados agora). */
  modelsReady: number;
  modelsRunning: number;
  estimateCents: number | null;
  /** Código do voucher, quando o pedido usou um. */
  voucherCode?: string;
  thumbUrl?: string;
  paymentStatus?: PaymentStatus;
};

// ───────── Vouchers (presente do dono: desconto nas esculturas) ─────────

/** Letras maiúsculas, números e hífen, de 4 a 24 caracteres (ex.: AUMOR-7K3M9Q). */
export const VOUCHER_CODE_PATTERN = /^[A-Z0-9-]{4,24}$/;

/** O que o cliente digita vira o formato guardado: sem espaços e em maiúsculas. */
export const normalizeVoucherCode = (code: string) => code.replace(/\s+/g, "").toUpperCase();

export type VoucherStatus = "active" | "used_up" | "expired" | "disabled";

export const VOUCHER_STATUS_LABEL: Record<VoucherStatus, string> = {
  active: "Ativo",
  used_up: "Esgotado",
  expired: "Vencido",
  disabled: "Desativado",
};

/**
 * As listas do painel de vouchers (o "repertório" do dono):
 *  - to_deliver: ativos, dentro da validade, com uso sobrando e ainda não entregues a ninguém;
 *  - delivered: entregues a alguém e ainda valendo (esperando o cliente usar);
 *  - used: já usados em algum pedido;
 *  - inactive: vencidos ou desativados.
 */
export const VOUCHER_FILTERS = ["to_deliver", "delivered", "used", "inactive", "all"] as const;
export type VoucherFilter = (typeof VOUCHER_FILTERS)[number];

export const VOUCHER_FILTER_LABEL: Record<VoucherFilter, string> = {
  to_deliver: "Para entregar",
  delivered: "Entregues",
  used: "Usados",
  inactive: "Vencidos ou desativados",
  all: "Todos",
};

/** Voucher aceito no carrinho: o código e o desconto (%) nas esculturas. */
export type VoucherCheckDto = { code: string; pct: number };

export type AdminVoucherDto = {
  id: string;
  code: string;
  /** Para quem ou por quê (só o dono vê). */
  label?: string;
  /** Quantos pedidos (de contas diferentes) podem usar. */
  maxUses: number;
  uses: number;
  /** Último instante em que vale (fim do dia escolhido, horário de Brasília). */
  expiresAt?: string;
  active: boolean;
  status: VoucherStatus;
  createdAt: string;
  /** Para quem o dono entregou o código (anotação dele) e quando marcou. */
  deliveredTo?: string;
  deliveredAt?: string;
  /** Pedidos que usaram, do mais novo para o mais antigo. */
  redemptions: { orderId: string; orderCode: string; at: string; accountEmail?: string }[];
};

export type AdminStatsDto = {
  byStatus: Record<OrderStatus, number>;
  total: number;
};

/** O que `GET /api/config` devolve. */
export type ConfigDto = {
  /** "demo" enquanto algum provedor de IA for simulado. */
  mode: "demo" | "live";
  imageProvider: { name: string; mode: "mock" | "live" };
  modelProvider: { name: string; mode: "mock" | "live" };
  /** Quantas prévias cada conta pode gerar (o dono pode liberar mais a uma conta). */
  previewsPerAccount: number;
  turnstileSiteKey?: string;
  /** Endereço para entrar com Google (só aparece se estiver ligado). */
  googleLoginUrl?: string;
  catalogVersion: string;
  /**
   * Pagamento pelo site. Ausente = desligado (o pagamento é combinado no WhatsApp).
   * mode "test" = credenciais de teste do Mercado Pago (ninguém paga de verdade).
   */
  payments?: { provider: "mercadopago" | "mock"; mode: "live" | "test" | "mock" };
};

export type ApiErrorBody = { error: { code: string; message: string } };
