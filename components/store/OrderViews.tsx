"use client";

import Link from "next/link";
import { portraitsOnSale } from "@/content/quadros";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Alert, Loading, StatusBadge, Timeline, formatDateTime } from "@/components/ui/Status";
import { isVoucherGift, productDetails, productLabel } from "@/lib/loja/produtos";
import { LoginPrompt } from "@/components/conta/LoginPrompt";
import { ApiError, api, fileUrl } from "@/lib/loja/api";
import { useAccount } from "@/lib/loja/conta";
import { useOrderHistory, type OrderRef } from "@/lib/loja/carrinho";
import { formatCents, formatInstallments } from "@/lib/loja/estimativa";
import { orderSupportUrl } from "@/lib/loja/pedido-whatsapp";
import { PAYMENT_STATUS_LABEL, paymentMethodLabel, type MyOrderDto, type OrderDto } from "@/lib/loja/tipos";
import { PayButton } from "./PayButton";

type Loaded = { state: "loading" } | { state: "ok"; order: OrderDto } | { state: "error"; message: string; notFound: boolean };

/** `sync`: confere o pagamento no Mercado Pago antes (o cliente acabou de voltar de lá). */
function useOrder(code: string | null, token: string | null, sync = false): Loaded {
  const [loaded, setLoaded] = useState<Loaded & { key?: string }>({ state: "loading" });
  const key = code && token ? `${code}:${token}` : undefined;

  useEffect(() => {
    if (!code || !token) return;
    let active = true;
    (sync ? api.syncPayment(code, token) : api.getOrder(code, token))
      .then((order) => active && setLoaded({ state: "ok", order, key }))
      .catch(
        (error) =>
          active &&
          setLoaded({
            state: "error",
            notFound: error instanceof ApiError && error.status === 404,
            message: error instanceof ApiError ? error.message : "Não foi possível carregar o pedido.",
            key,
          }),
      );
    return () => {
      active = false;
    };
  }, [code, token, key, sync]);

  if (!key) return { state: "error", message: "Link do pedido incompleto. Use o link que enviamos ou o de Meus pedidos.", notFound: true };
  // evita mostrar o pedido anterior enquanto o novo carrega
  return loaded.key === key || loaded.state === "loading" ? loaded : { state: "loading" };
}

// ───────── Pagamento (no pedido) ─────────

const brlTime = (iso: string) => formatDateTime(iso);

function PaymentPanel({
  order,
  token,
  refreshing,
  onRefresh,
}: {
  order: OrderDto;
  token: string;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const p = order.payment;
  if (!p && !order.canPay) return null;
  const method = paymentMethodLabel(p?.method);
  const refresh = (
    <Button variant="secondary" size="md" onClick={onRefresh} disabled={refreshing}>
      {refreshing ? "Conferindo…" : "Já paguei: atualizar"}
    </Button>
  );

  let body: React.ReactNode;
  if (p?.status === "approved") {
    body = (
      <>
        <p className="rounded-soft bg-pearl p-3">
          <strong>Pagamento aprovado.</strong> {formatCents(p.paidCents ?? null)}
          {method ? ` no ${method}` : ""}
          {p.installments && p.installments > 1 ? ` em ${p.installments}x` : ""}
          {p.paidAt ? `, em ${brlTime(p.paidAt)}` : ""}.
        </p>
        <p>
          Tudo certo! A sua escultura entra na produção e cada etapa aparece aqui, no andamento.{" "}
          {order.deliveryMethod === "retirada"
            ? "Avisamos você quando ela estiver pronta para retirar."
            : "Depois de pronta, ela segue para o endereço do pedido."}
        </p>
      </>
    );
  } else if (p?.status === "in_process") {
    body = (
      <>
        <p>O Mercado Pago está analisando o pagamento. Assim que ele aprovar, o pedido é confirmado aqui.</p>
        {refresh}
      </>
    );
  } else if (p?.status === "pending") {
    body = (
      <>
        <p>Aguardando o pagamento. Se você gerou um Pix, pague pelo app do banco: a confirmação aparece aqui em instantes.</p>
        {refresh}
        {order.canPay && <PayButton code={order.code} token={token} label="Pagar de outra forma" size="md" />}
      </>
    );
  } else if (p?.status === "rejected" || p?.status === "cancelled") {
    body = (
      <>
        <Alert>O pagamento não foi aprovado. Tente de novo, com outro cartão ou com Pix.</Alert>
        {order.canPay && <PayButton code={order.code} token={token} label="Tentar de novo" size="md" />}
      </>
    );
  } else if (p?.status === "refunded" || p?.status === "charged_back") {
    body = <p>{p.status === "refunded" ? "O pagamento foi devolvido." : "O pagamento foi contestado no cartão."} Qualquer dúvida, fale com a gente.</p>;
  } else {
    body = (
      <>
        <p>Falta pagar {formatCents(order.estimateCents)}.</p>
        <PayButton code={order.code} token={token} size="md" />
        {refresh}
      </>
    );
  }

  return (
    <div className="grid gap-3">
      <h2 className="font-display text-xl font-extrabold">
        Pagamento{p ? <span className="sr-only">: {PAYMENT_STATUS_LABEL[p.status]}</span> : null}
      </h2>
      {body}
    </div>
  );
}

// ───────── /pedido?c=…&t=… ─────────

/** Quantas vezes a página confere sozinha o pagamento na volta do Mercado Pago (a cada 5 s). */
const AUTO_CHECKS = 6;

export function OrderView() {
  const params = useSearchParams();
  const code = params.get("c");
  const token = params.get("t");
  // voltou do Mercado Pago: confere o pagamento já (o aviso dele pode ainda não ter chegado)
  const [returning] = useState(() => params.get("pagamento") === "retorno");
  const loaded = useOrder(code, token, returning);
  const history = useOrderHistory();
  const [fresh, setFresh] = useState<OrderDto>();
  const [checks, setChecks] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  // abriu o link em outro aparelho: guarda no histórico daqui
  const loadedOrder = loaded.state === "ok" ? loaded.order : undefined;
  const order = fresh && fresh.code === loadedOrder?.code ? fresh : loadedOrder;
  const { add } = history;
  const known = history.orders.some((o) => o.code === order?.code);
  useEffect(() => {
    if (order && token && !known) {
      add({ code: order.code, token, createdAt: order.createdAt, itemCount: order.items.length });
    }
  }, [order, token, known, add]);

  // tira da barra de endereço o que o Mercado Pago acrescentou (fica só o link do pedido)
  useEffect(() => {
    if (returning && code && token) {
      window.history.replaceState(null, "", `/pedido?c=${encodeURIComponent(code)}&t=${encodeURIComponent(token)}`);
    }
  }, [returning, code, token]);

  // na volta do Mercado Pago, um Pix ou cartão pode levar alguns segundos para aparecer
  const status = order?.payment?.status;
  const waiting = returning && !!order && (status === "pending" || status === "in_process" || (!status && order.canPay));
  useEffect(() => {
    if (!waiting || checks >= AUTO_CHECKS || !code || !token) return;
    const timer = setTimeout(() => {
      api
        .syncPayment(code, token)
        .then(setFresh)
        .catch(() => {})
        .finally(() => setChecks((n) => n + 1));
    }, 5000);
    return () => clearTimeout(timer);
  }, [waiting, checks, code, token]);

  async function refresh() {
    if (!code || !token) return;
    setRefreshing(true);
    try {
      setFresh(await api.syncPayment(code, token));
    } catch {
      /* continua o que já está na tela */
    } finally {
      setRefreshing(false);
    }
  }

  if (loaded.state === "loading") return <Loading>Carregando o pedido…</Loading>;
  if (loaded.state === "error") {
    return (
      <div className="grid max-w-xl gap-4">
        <Alert>{loaded.message}</Alert>
        <div className="flex flex-wrap gap-3">
          <Button href="/meus-pedidos" size="md">Meus pedidos</Button>
          <Button href="/contato" size="md" variant="secondary">Falar com a gente</Button>
        </div>
      </div>
    );
  }

  const o = order ?? loaded.order;
  const paidOnline = o.payment?.status === "approved";
  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_22rem] lg:items-start">
      <div className="grid gap-6">
        <div className="flex flex-wrap items-center gap-3">
          <StatusBadge status={o.status} audience="customer" />
          <span className="text-ink-soft">Feito em {formatDateTime(o.createdAt)}</span>
        </div>

        <ul className="grid gap-4" aria-label="Itens do pedido">
          {o.items.map((item) => (
            <Card as="li" key={item.id} className="flex gap-4 sm:gap-6">
              <div className="size-24 shrink-0 overflow-hidden rounded-soft bg-pearl sm:size-32">
                {item.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={fileUrl(item.imageUrl)} alt={`Prévia: ${productLabel(item)}${item.petName ? ` de ${item.petName}` : ""}`} className="size-full object-contain" />
                ) : null}
              </div>
              <div className="grid content-start gap-1">
                <h3 className="font-display text-xl font-extrabold">
                  {productLabel(item)} {item.petName ? `de ${item.petName}` : "do seu pet"}
                </h3>
                <p className="text-ink-soft">
                  {productDetails(item)}
                </p>
                <p className="font-semibold">{isVoucherGift(item) ? "Grátis com o voucher" : formatCents(item.unitCents)}</p>
              </div>
            </Card>
          ))}
        </ul>

        <div className="grid gap-1 border-t border-line pt-4">
          {o.discountCents > 0 && (
            <p className="flex justify-between gap-3 text-sm text-ink-soft">
              <span>Desconto da 2ª escultura</span>
              <span className="whitespace-nowrap">− {formatCents(o.discountCents)}</span>
            </p>
          )}
          {o.voucherCode && o.voucherDiscountCents > 0 && (
            <p className="flex justify-between gap-3 text-sm text-ink-soft">
              <span>Desconto do voucher {o.voucherCode}</span>
              <span className="whitespace-nowrap">− {formatCents(o.voucherDiscountCents)}</span>
            </p>
          )}
          {/* pedidos de antes de 07/12/2026: o voucher era uma escultura de 10 cm de presente */}
          {o.voucherCode && o.items.some(isVoucherGift) && (
            <p className="flex justify-between gap-3 text-sm text-ink-soft">
              <span>Voucher {o.voucherCode}: escultura de 10 cm</span>
              <span className="whitespace-nowrap">Grátis</span>
            </p>
          )}
          {o.shipping ? (
            <p className="flex justify-between gap-3 text-sm text-ink-soft">
              <span>Frete ({o.shipping.label})</span>
              <span className="whitespace-nowrap">{formatCents(o.shipping.cents)}</span>
            </p>
          ) : o.deliveryMethod === "retirada" ? (
            <p className="flex justify-between gap-3 text-sm text-ink-soft">
              <span>Retirada com a loja</span>
              <span className="whitespace-nowrap">Sem frete</span>
            </p>
          ) : null}
          <p className="flex justify-between gap-3 text-lg">
            <span>Total</span>
            <strong>{formatCents(o.estimateCents)}</strong>
          </p>
        </div>
        <p className="-mt-4 text-sm text-ink-soft">
          {o.estimateCents === null
            ? "O valor final é combinado com você depois do pedido."
            : o.estimateCents === 0
              ? "Presente do voucher: não há nada a pagar."
              : paidOnline
                ? `Pago pelo Mercado Pago${o.shipping ? ", com o frete" : ""}.`
                : o.canPay || o.payment
                  ? `Pague pelo Mercado Pago: à vista no Pix${formatInstallments(o.estimateCents) ? ` ou ${formatInstallments(o.estimateCents)} no cartão` : " ou no cartão"}.`
                  : `${formatInstallments(o.estimateCents) ? `À vista ou ${formatInstallments(o.estimateCents)}. ` : ""}A forma de pagamento é combinada com você depois do pedido.`}
        </p>
      </div>

      <aside className="grid gap-6 rounded-card border border-line border-t-4 border-t-gold bg-white p-5 shadow-soft sm:p-6">
        <div>
          <p className="text-sm text-ink-soft">Pedido</p>
          <p className="font-display text-3xl font-extrabold text-pink-deep">{o.code}</p>
        </div>
        {token && <PaymentPanel order={o} token={token} refreshing={refreshing} onRefresh={() => void refresh()} />}
        <div>
          <h2 className="mb-3 font-display text-xl font-extrabold">Andamento</h2>
          <Timeline events={o.timeline} audience="customer" />
        </div>
        <Button href={orderSupportUrl(o.code)} variant="secondary" size="md">
          Falar sobre este pedido
        </Button>
      </aside>
    </div>
  );
}

// ───────── /meus-pedidos ─────────

function OrderRow({ order: ref }: { order: OrderRef }) {
  const loaded = useOrder(ref.code, ref.token);
  return (
    <Card as="li" className="flex flex-wrap items-center justify-between gap-4">
      <div className="grid gap-1">
        <p className="font-display text-2xl font-extrabold text-pink-deep">{ref.code}</p>
        <p className="text-sm text-ink-soft">
          {formatDateTime(ref.createdAt)} · {ref.itemCount} {ref.itemCount === 1 ? "item" : "itens"}
          {loaded.state === "ok" && ` · ${formatCents(loaded.order.estimateCents)}`}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {loaded.state === "ok" && <StatusBadge status={loaded.order.status} audience="customer" />}
        {loaded.state === "loading" && <span className="text-sm text-ink-soft">Atualizando…</span>}
        {loaded.state === "error" && <span className="text-sm text-ink-soft">Sem atualização</span>}
        <Button href={`/pedido?c=${ref.code}&t=${ref.token}`} size="sm" variant="secondary">
          Ver o pedido<span className="sr-only"> {ref.code}</span>
        </Button>
      </div>
    </Card>
  );
}

/** Pedido da lista da conta: o servidor já manda o status, então não há uma consulta por pedido. */
function AccountOrderRow({ order }: { order: MyOrderDto }) {
  return (
    <Card as="li" className="flex flex-wrap items-center justify-between gap-4">
      <div className="grid gap-1">
        <p className="font-display text-2xl font-extrabold text-pink-deep">{order.code}</p>
        <p className="text-sm text-ink-soft">
          {formatDateTime(order.createdAt)} · {order.itemCount} {order.itemCount === 1 ? "item" : "itens"} ·{" "}
          {formatCents(order.estimateCents)}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <StatusBadge status={order.status} audience="customer" />
        {order.paymentStatus && order.paymentStatus !== "approved" && (
          <span className="text-sm font-semibold text-ink-soft">{PAYMENT_STATUS_LABEL[order.paymentStatus]}</span>
        )}
        <Button href={`/pedido?c=${order.code}&t=${order.token}`} size="sm" variant="secondary">
          Ver o pedido<span className="sr-only"> {order.code}</span>
        </Button>
      </div>
    </Card>
  );
}

type Mine = { state: "loading" } | { state: "ok"; orders: MyOrderDto[] } | { state: "error"; message: string };

export function MyOrders() {
  const { status, user } = useAccount();
  const { orders: local } = useOrderHistory();
  const [mine, setMine] = useState<Mine & { for?: string }>({ state: "loading" });
  const userId = user?.id;

  useEffect(() => {
    if (!userId) return;
    let active = true;
    api
      .myOrders()
      .then(({ orders }) => active && setMine({ state: "ok", orders, for: userId }))
      .catch(
        (error) =>
          active &&
          setMine({
            state: "error",
            message: error instanceof ApiError ? error.message : "Não foi possível carregar os seus pedidos.",
            for: userId,
          }),
      );
    return () => {
      active = false;
    };
  }, [userId]);

  if (status === "loading") return <Loading>Carregando os seus pedidos…</Loading>;

  // pedidos que só existem neste aparelho (feitos antes de a conta existir): continuam acessíveis
  const serverCodes = new Set(mine.state === "ok" ? mine.orders.map((o) => o.code) : []);
  const localOnly = local.filter((o) => !serverCodes.has(o.code));

  const list =
    user && mine.state === "ok" && mine.for === userId ? mine.orders : [];
  const nothing = list.length === 0 && localOnly.length === 0;

  return (
    <div className="grid gap-8">
      {!user && (
        <LoginPrompt
          title="Entre para ver os seus pedidos"
          text="Os pedidos ficam na sua conta e aparecem em qualquer aparelho. Se você tem o link de um pedido (o que enviamos para você), ele abre direto, sem login."
          className="mx-auto w-full max-w-2xl"
        />
      )}

      {user && (mine.state === "loading" || mine.for !== userId) && <Loading>Carregando os seus pedidos…</Loading>}
      {user && mine.state === "error" && mine.for === userId && <Alert>{mine.message}</Alert>}

      {list.length > 0 && (
        <ul className="grid gap-4" aria-label="Seus pedidos">
          {list.map((order) => (
            <AccountOrderRow key={order.code} order={order} />
          ))}
        </ul>
      )}

      {localOnly.length > 0 && (
        <div className="grid gap-4">
          <h2 className="font-display text-xl font-extrabold">Pedidos guardados neste aparelho</h2>
          <ul className="grid gap-4" aria-label="Pedidos guardados neste aparelho">
            {localOnly.map((order) => (
              <OrderRow key={order.code} order={order} />
            ))}
          </ul>
        </div>
      )}

      {user && mine.state === "ok" && mine.for === userId && nothing && (
        <div className="mx-auto grid max-w-md justify-items-center gap-4 text-center">
          <p className="font-display text-2xl font-extrabold">Você ainda não fez nenhum pedido</p>
          <p className="text-ink-soft">Os pedidos que você enviar ficam aqui, na sua conta.</p>
          <div className="flex flex-wrap justify-center gap-3">
            <Button href="/personalizar">Criar escultura</Button>
            {portraitsOnSale && <Button href="/quadros/personalizar" variant="secondary">Criar meu quadro</Button>}
          </div>
        </div>
      )}

      {user && (
        <p className="text-sm text-ink-soft">
          Para tirar dúvidas, fale com a gente pelo{" "}
          <Link href="/contato" className="font-semibold text-pink-deep underline underline-offset-4">
            contato
          </Link>
          .
        </p>
      )}
    </div>
  );
}
