// Configuração do servidor, lida das variáveis de ambiente (Netlify: Site
// configuration > Environment variables). Veja `.env.example` para a lista
// completa. Nada aqui tem prefixo NEXT_PUBLIC_: segredos nunca vão para o site.

import { randomBytes } from "node:crypto";
import { catalog, previewsPerAccount } from "../content/estatua";
import { portraitsOnSale } from "../content/quadros";

export type ServerConfig = {
  /** true em produção na Netlify (ou NODE_ENV=production). */
  isProd: boolean;
  siteUrl: string;

  // Contas dos clientes
  /** Quem faz o login: "supabase" (Supabase Auth, produção) ou "memory" (desenvolvimento). */
  authProvider: "memory" | "supabase";
  /** Chave pública (anon) do Supabase: só o servidor a usa, para falar com o Auth. */
  supabaseAnonKey?: string;
  /** Só "memory": exigir confirmação de e-mail, como o Supabase faz em produção. */
  authMemoryVerify: boolean;
  /** Mostrar o botão "Entrar com Google" (exige o Google ligado no Supabase). */
  authGoogle: boolean;
  /** Quantas prévias cada conta pode gerar (o dono libera mais a quem quiser). */
  previewsPerAccount: number;
  /** Quanto dura o login do cliente neste aparelho, em dias. */
  userSessionTtlDays: number;
  /**
   * Quadros à venda (prévia e pedido). Vem de `portraitsOnSale` (content/quadros.ts),
   * o mesmo valor que esconde os quadros no site. QUADROS_ENABLED=1|0 só para testes.
   */
  portraitsEnabled: boolean;

  // Painel do dono
  /**
   * E-mails das contas que são o DONO (só elas entram no painel; entram pelo login
   * normal do site). Vazio = painel desligado para todo mundo.
   */
  adminEmails: string[];
  /** Segredo do servidor: assina os links temporários dos arquivos e embaralha o IP. */
  sessionSecret: string;

  // Provedores de IA
  imageProvider: string;
  modelProvider: string;
  geminiApiKey?: string;
  geminiImageModel: string;
  /** Prazo menor que os 60 s da função síncrona, reservando margem para salvar a imagem. */
  geminiTimeoutMs: number;
  /** Reserva conservadora por tentativa, em centavos de real; não é uma fatura do Google. */
  geminiEstimatedCostCents: number;
  meshyApiKey?: string;
  /** Modelo do Meshy (ex.: meshy-7.1). */
  meshyAiModel: string;
  /** Triângulos do STL (100 a 300000); 0 = malha completa do Meshy, sem simplificar. */
  meshyTargetPolycount: number;
  /** Quanto custa um crédito do Meshy, em centavos de real (0 = não contar o custo). */
  meshyCreditCostCents: number;
  /** Quando gerar o arquivo 3D sozinho: nunca (só pelo painel), ao receber o pedido, ou ao confirmar. */
  modelAuto: "never" | "order" | "confirmed";
  /** Imagens de referência de estilo enviadas à IA junto com a foto (caminhos relativos). */
  styleReferenceFiles: string[];
  /** Só os provedores simulados: quanto demoram para "terminar". */
  mockDelayMs: number

  // Pagamento
  /**
   * "mercadopago" (Checkout Pro), "mock" (simulado, só desenvolvimento) ou "none"
   * (desligado: o pagamento é combinado no WhatsApp, como antes).
   */
  paymentProvider: "none" | "mock" | "mercadopago";
  /** O Access Token em uso (o de produção, ou o de teste com MERCADOPAGO_TEST=1). */
  mercadoPagoAccessToken?: string;
  /** Credenciais de teste do Mercado Pago: ninguém paga de verdade. */
  mercadoPagoTest: boolean;
  /** Assinatura secreta dos avisos (Webhooks) do Mercado Pago; opcional. */
  mercadoPagoWebhookSecret?: string;
  /** Máximo de parcelas no cartão (o mesmo número que o site anuncia). */
  paymentMaxInstallments: number;

  // Proteção de custo e abuso
  /** Teto de prévias por rede por dia (corta quem cria várias contas na mesma conexão). */
  previewsPerDayPerIp: number;
  /** Teto diário de gasto com IA, em centavos. 0 = sem teto. */
  dailyBudgetCents: number;
  generationTimeoutMs: number;
  ipHashSalt: string;
  turnstileSecret?: string;
  turnstileSiteKey?: string;
  maxPhotoBytes: number;

  // Dados
  store: "memory" | "supabase";
  files: "memory" | "supabase";
  supabaseUrl?: string;
  supabaseServiceKey?: string;
  supabaseBucket: string;

  /** Origens extras com acesso (CORS): só para desenvolvimento (next dev em outra porta). */
  allowedOrigins: string[];
};

type Env = Record<string, string | undefined>;

const int = (value: string | undefined, fallback: number) => {
  const n = Number.parseInt(value ?? "", 10);
  return Number.isFinite(n) ? n : fallback;
};

export function loadConfig(env: Env = process.env): ServerConfig {
  const isProd =
    env.NODE_ENV === "production" ||
    (env.NETLIFY === "true" && env.CONTEXT === "production");

  const store = (env.STORE ?? (env.SUPABASE_URL ? "supabase" : "memory")) as ServerConfig["store"];
  const files = (env.FILES ?? store) as ServerConfig["files"];

  if (isProd && (store === "memory" || files === "memory") && env.ALLOW_MEMORY_STORE !== "1") {
    throw new Error(
      "Em produção os dados não podem ficar em memória (somem a cada execução). " +
        "Configure SUPABASE_URL e SUPABASE_SERVICE_KEY (veja .env.example).",
    );
  }

  const authProvider = (env.AUTH_PROVIDER ??
    (env.SUPABASE_URL && env.SUPABASE_ANON_KEY ? "supabase" : "memory")) as ServerConfig["authProvider"];
  if (authProvider !== "memory" && authProvider !== "supabase") {
    throw new Error(`AUTH_PROVIDER="${authProvider}" não existe. Use "memory" ou "supabase".`);
  }
  if (isProd && authProvider === "memory" && env.ALLOW_MEMORY_STORE !== "1") {
    throw new Error(
      "Em produção o login não pode ser o simulado (as contas somem a cada execução). " +
        "Configure SUPABASE_URL e SUPABASE_ANON_KEY (veja .env.example).",
    );
  }

  const sessionSecret = env.ADMIN_SESSION_SECRET ?? randomBytes(32).toString("hex");
  if (isProd && !env.ADMIN_SESSION_SECRET) {
    throw new Error("Configure ADMIN_SESSION_SECRET em produção.");
  }

  // Pagamento: com o token na Netlify, o Mercado Pago liga sozinho (como o Supabase).
  const mercadoPagoTest = env.MERCADOPAGO_TEST === "1";
  const mercadoPagoAccessToken =
    (mercadoPagoTest ? env.MERCADOPAGO_TEST_ACCESS_TOKEN : env.MERCADOPAGO_ACCESS_TOKEN) || undefined;
  const paymentProvider = (env.PAYMENT_PROVIDER ||
    (mercadoPagoAccessToken ? "mercadopago" : "none")) as ServerConfig["paymentProvider"];
  if (!["none", "mock", "mercadopago"].includes(paymentProvider)) {
    throw new Error(`PAYMENT_PROVIDER="${paymentProvider}" não existe. Use "mercadopago", "mock" ou "none".`);
  }
  if (paymentProvider === "mercadopago" && !mercadoPagoAccessToken) {
    throw new Error(
      mercadoPagoTest
        ? "MERCADOPAGO_TEST=1 exige MERCADOPAGO_TEST_ACCESS_TOKEN (o Access Token de teste)."
        : "PAYMENT_PROVIDER=mercadopago exige MERCADOPAGO_ACCESS_TOKEN (o Access Token de produção).",
    );
  }
  if (paymentProvider === "mercadopago" && !/^(APP_USR|TEST)-[\w-]{20,}$/.test(mercadoPagoAccessToken ?? "")) {
    throw new Error(
      "O Access Token do Mercado Pago deve começar com APP_USR- (confira se não é a Public Key nem o Client Secret).",
    );
  }
  if (isProd && paymentProvider === "mock") {
    throw new Error("Em produção o pagamento não pode ser o simulado. Use PAYMENT_PROVIDER=mercadopago ou none.");
  }

  const geminiTimeoutMs = int(env.GEMINI_TIMEOUT_MS, 45_000);
  if (geminiTimeoutMs < 1_000 || geminiTimeoutMs > 50_000) {
    throw new Error("GEMINI_TIMEOUT_MS deve ficar entre 1000 e 50000 para caber na função da Netlify.");
  }

  return {
    isProd,
    siteUrl: (env.SITE_URL || env.URL || "http://localhost:8888").replace(/\/$/, ""),

    authProvider,
    supabaseAnonKey: env.SUPABASE_ANON_KEY || undefined,
    authMemoryVerify: env.AUTH_MEMORY_VERIFY === "1",
    authGoogle: env.AUTH_GOOGLE === "1",
    previewsPerAccount: int(env.PREVIEWS_PER_ACCOUNT, previewsPerAccount),
    userSessionTtlDays: int(env.USER_SESSION_TTL_DAYS, 30),
    portraitsEnabled: env.QUADROS_ENABLED ? env.QUADROS_ENABLED === "1" : portraitsOnSale,

    adminEmails: (env.ADMIN_EMAILS ?? "")
      .split(/[,;\s]+/)
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
    sessionSecret,

    imageProvider: env.IMAGE_PROVIDER ?? "mock",
    modelProvider: env.MODEL_PROVIDER ?? "mock",
    geminiApiKey: env.GEMINI_API_KEY || undefined,
    geminiImageModel: env.GEMINI_IMAGE_MODEL || "gemini-3.1-flash-image",
    geminiTimeoutMs,
    geminiEstimatedCostCents: int(env.GEMINI_ESTIMATED_COST_CENTS, 0),
    meshyApiKey: env.MESHY_API_KEY || undefined,
    meshyAiModel: env.MESHY_AI_MODEL || "meshy-7.1",
    meshyTargetPolycount: int(env.MESHY_TARGET_POLYCOUNT, 300_000),
    meshyCreditCostCents: Number(env.MESHY_CREDIT_COST_CENTS || 0),
    modelAuto: (["never", "order", "confirmed"].includes(env.MODEL_AUTO ?? "")
      ? env.MODEL_AUTO
      : "never") as ServerConfig["modelAuto"],
    styleReferenceFiles: (env.STYLE_REFERENCE_FILES ?? "public/images/esculturas/mel.webp")
      .split(",")
      .map((f) => f.trim())
      .filter((f) => f && f.toLowerCase() !== "none"),
    mockDelayMs: int(env.MOCK_DELAY_MS, 2500),

    paymentProvider,
    mercadoPagoAccessToken: paymentProvider === "mercadopago" ? mercadoPagoAccessToken : undefined,
    mercadoPagoTest,
    mercadoPagoWebhookSecret: env.MERCADOPAGO_WEBHOOK_SECRET || undefined,
    paymentMaxInstallments: Math.min(12, Math.max(1, int(env.MERCADOPAGO_MAX_INSTALLMENTS, catalog.installments ?? 1))),

    previewsPerDayPerIp: int(env.PREVIEWS_PER_DAY_PER_IP, 8),
    dailyBudgetCents: int(env.PREVIEW_DAILY_BUDGET_CENTS, 0),
    generationTimeoutMs: int(env.GENERATION_TIMEOUT_MS, 5 * 60 * 1000),
    ipHashSalt: env.IP_HASH_SALT ?? sessionSecret,
    turnstileSecret: env.TURNSTILE_SECRET || undefined,
    turnstileSiteKey: env.TURNSTILE_SITE_KEY || env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || undefined,
    maxPhotoBytes: int(env.MAX_PHOTO_BYTES, 5 * 1024 * 1024),

    store,
    files,
    supabaseUrl: env.SUPABASE_URL || undefined,
    supabaseServiceKey: env.SUPABASE_SERVICE_KEY || undefined,
    supabaseBucket: env.SUPABASE_BUCKET ?? "cristal-pet",

    allowedOrigins: (env.ALLOWED_ORIGINS ?? "")
      .split(",")
      .map((o) => o.trim())
      .filter(Boolean),
  };
}
