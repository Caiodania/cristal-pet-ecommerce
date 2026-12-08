// Cliente da API (`/api/*`, as Netlify Functions). Roda no navegador.
//
// Em produção e em `npm run dev:full` o site e a API estão na mesma origem.
// Para `next dev` (porta 3000) com a API em outra porta, defina
// NEXT_PUBLIC_API_URL=http://localhost:8888 (e ALLOWED_ORIGINS no servidor).

import type {
  Address,
  DeliveryMethod,
  AdminOrderDto,
  AdminOrderSummaryDto,
  AdminStatsDto,
  AdminUserDto,
  AdminVoucherDto,
  ApiErrorBody,
  AuthResultDto,
  ConfigDto,
  ItemConfig,
  ModelDto,
  MyOrderDto,
  NameSide,
  OrderDto,
  OrderStatus,
  PreviewDto,
  SessionDto,
  VoucherCheckDto,
  VoucherFilter,
} from "./tipos";

const BASE = process.env.NEXT_PUBLIC_API_URL ?? "";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

type RequestOptions = { json?: unknown; body?: Blob; timeoutMs?: number };

async function request<T>(method: string, path: string, opts: RequestOptions = {}): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 30_000);
  try {
    const headers: Record<string, string> = {};
    let body: BodyInit | undefined;
    if (opts.json !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(opts.json);
    } else if (opts.body) {
      headers["Content-Type"] = opts.body.type || "application/octet-stream";
      body = opts.body;
    }
    const response = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body,
      signal: controller.signal,
      // o cookie do painel precisa ir (e voltar) também quando a API está em outra porta
      credentials: BASE ? "include" : "same-origin",
    });
    const text = await response.text();
    const data = text ? JSON.parse(text) : null;
    if (!response.ok) {
      const error = (data as ApiErrorBody | null)?.error;
      throw new ApiError(response.status, error?.code ?? "http_error", error?.message ?? "Algo deu errado. Tente de novo.");
    }
    return data as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new ApiError(0, "timeout", "A conexão demorou demais. Tente de novo.");
    }
    throw new ApiError(0, "network", "Sem conexão com o servidor. Verifique a internet e tente de novo.");
  } finally {
    clearTimeout(timer);
  }
}

/** Links de arquivo relativos (`/api/files/…`) precisam do prefixo quando a API está em outra origem. */
export const fileUrl = (url: string | undefined) =>
  url && url.startsWith("/") ? `${BASE}${url}` : url;

const q = (params: Record<string, string | number | undefined>) => {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") search.set(k, String(v));
  const s = search.toString();
  return s ? `?${s}` : "";
};

export const api = {
  config: () => request<ConfigDto>("GET", "/api/config"),

  // ───────── Conta do cliente ─────────
  auth: {
    me: () => request<SessionDto>("GET", "/api/auth/me"),
    signup: (input: { name: string; email: string; password: string; turnstileToken?: string }) =>
      request<AuthResultDto>("POST", "/api/auth/signup", { json: input }),
    login: (input: { email: string; password: string }) =>
      request<AuthResultDto>("POST", "/api/auth/login", { json: input }),
    logout: () => request<{ ok: true }>("POST", "/api/auth/logout", { json: {} }),
    forgot: (input: { email: string; turnstileToken?: string }) =>
      request<{ ok: true }>("POST", "/api/auth/forgot", { json: input }),
    resend: (email: string) => request<{ ok: true }>("POST", "/api/auth/resend", { json: { email } }),
    /** O token do link do e-mail de confirmação (ou do retorno do Google). */
    confirm: (accessToken: string) => request<AuthResultDto>("POST", "/api/auth/confirm", { json: { accessToken } }),
    reset: (input: { accessToken: string; password: string }) =>
      request<AuthResultDto>("POST", "/api/auth/reset", { json: input }),
  },
  /** Endereço pelo CEP (8 números). `found: false` = digitar à mão. */
  cep: (cep: string) =>
    request<{ found: boolean; address?: { street: string; neighborhood: string; city: string; state: string } }>(
      "GET",
      `/api/cep/${cep}`,
    ),
  myOrders: () => request<{ orders: MyOrderDto[] }>("GET", "/api/me/orders"),

  createPreview: (input: { options: ItemConfig }) =>
    request<PreviewDto>("POST", "/api/previews", { json: input }),
  uploadPhoto: (id: string, photo: Blob) =>
    request<PreviewDto>("PUT", `/api/previews/${id}/photo`, { body: photo, timeoutMs: 60_000 }),
  startPreview: (id: string) => request<PreviewDto>("POST", `/api/previews/${id}/start`, { json: {}, timeoutMs: 65_000 }),
  getPreview: (id: string) => request<PreviewDto>("GET", `/api/previews/${id}`),
  regeneratePreview: (id: string, input: { options?: ItemConfig; deferStart?: boolean }) =>
    request<PreviewDto>("POST", `/api/previews/${id}/regenerate`, { json: input, timeoutMs: 65_000 }),

  createOrder: (input: {
    previewIds: string[];
    customer: {
      name: string;
      phone: string;
      delivery: DeliveryMethod;
      /** Só na entrega. */
      address?: Address;
      notes?: string;
    };
    consent: boolean;
    /** Código do voucher aplicado no carrinho (o servidor confere de novo e calcula o desconto). */
    voucherCode?: string;
    /** Só a conta do dono: o pedido entra confirmado, sem pagamento (o servidor ignora nas outras). */
    skipPayment?: boolean;
  }) => request<{ order: OrderDto; token: string }>("POST", "/api/orders", { json: input }),
  /** Confere o voucher antes do pedido, para o carrinho mostrar o total certo. */
  checkVoucher: (code: string) => request<VoucherCheckDto>("POST", "/api/vouchers/check", { json: { code } }),
  getOrder: (code: string, token: string) =>
    request<OrderDto>("GET", `/api/orders/${encodeURIComponent(code)}${q({ t: token })}`),
  /** O link de pagamento do pedido (Mercado Pago). */
  payOrder: (code: string, token: string) =>
    request<{ url: string }>("POST", `/api/orders/${encodeURIComponent(code)}/pay${q({ t: token })}`, { json: {} }),
  /** Confere o pagamento no Mercado Pago e devolve o pedido atualizado. */
  syncPayment: (code: string, token: string) =>
    request<OrderDto>("POST", `/api/orders/${encodeURIComponent(code)}/payment/sync${q({ t: token })}`, { json: {} }),

  admin: {
    stats: () => request<AdminStatsDto>("GET", "/api/admin/stats"),
    orders: (params: { status?: OrderStatus; q?: string; page?: number }) =>
      request<{ orders: AdminOrderSummaryDto[]; total: number; pageSize: number }>(
        "GET",
        `/api/admin/orders${q(params)}`,
      ),
    order: (id: string) => request<AdminOrderDto>("GET", `/api/admin/orders/${id}`),
    users: (params: { q?: string; page?: number }) =>
      request<{ users: AdminUserDto[]; total: number; pageSize: number }>("GET", `/api/admin/users${q(params)}`),
    grantPreviews: (id: string, bonusPreviews: number) =>
      request<AdminUserDto>("PATCH", `/api/admin/users/${id}`, { json: { bonusPreviews } }),
    updateOrder: (id: string, patch: { status?: OrderStatus; note?: string; adminNotes?: string }) =>
      request<AdminOrderDto>("PATCH", `/api/admin/orders/${id}`, { json: patch }),
    syncPayment: (id: string) => request<AdminOrderDto>("POST", `/api/admin/orders/${id}/payment/sync`, { json: {} }),
    startModel: (id: string, itemId: string, opts: { regenerate?: boolean } = {}) =>
      request<ModelDto>("POST", `/api/admin/orders/${id}/items/${itemId}/model`, { json: opts }),
    model: (id: string, itemId: string) =>
      request<ModelDto>("GET", `/api/admin/orders/${id}/items/${itemId}/model`),
    /** Grava o nome do pet em outro lado da base, tira, ou grava num arquivo antigo (não usa o Meshy). */
    setModelName: (id: string, itemId: string, side: NameSide | "auto" | "nenhum") =>
      request<ModelDto>("POST", `/api/admin/orders/${id}/items/${itemId}/model/name`, { json: { side } }),
    vouchers: (params: { q?: string; status?: VoucherFilter; page?: number }) =>
      request<{ vouchers: AdminVoucherDto[]; total: number; pageSize: number; counts: Record<VoucherFilter, number> }>(
        "GET",
        `/api/admin/vouchers${q(params)}`,
      ),
    /** A lista inteira (sem os pedidos), para copiar, imprimir ou baixar. */
    exportVouchers: (params: { q?: string; status?: VoucherFilter }) =>
      request<{ vouchers: AdminVoucherDto[]; total: number }>("GET", `/api/admin/vouchers/export${q(params)}`),
    createVoucher: (input: { code?: string; label?: string; maxUses: number; expiresOn?: string }) =>
      request<AdminVoucherDto>("POST", "/api/admin/vouchers", { json: input }),
    /** Vários códigos de uso único de uma vez (cada um é o presente de uma pessoa). */
    createVoucherBatch: (input: { count: number; label?: string; expiresOn?: string }) =>
      request<{ vouchers: AdminVoucherDto[] }>("POST", "/api/admin/vouchers/batch", { json: input }),
    updateVoucher: (
      id: string,
      patch: {
        active?: boolean;
        label?: string | null;
        maxUses?: number;
        expiresOn?: string | null;
        delivered?: boolean;
        deliveredTo?: string | null;
      },
    ) => request<AdminVoucherDto>("PATCH", `/api/admin/vouchers/${id}`, { json: patch }),
  },
};
