"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ContactButton } from "@/components/ui/CtaButtons";
import { CheckboxField, TextAreaField, TextField } from "@/components/ui/Field";
import { Alert, Loading } from "@/components/ui/Status";
import { ArrowRightIcon, TrashIcon } from "@/components/ui/icons";
import { productDetails, productLabel, retiredColor, retiredColorMessage } from "@/lib/loja/produtos";
import { ApiError, api, fileUrl } from "@/lib/loja/api";
import { LoginPrompt } from "@/components/conta/LoginPrompt";
import { EMPTY_ENTREGA, EntregaForm, toAddress, validateEntrega, type EntregaErrors, type EntregaValues } from "./EntregaForm";
import { useCart, useOrderHistory, type CartItem } from "@/lib/loja/carrinho";
import { account, useAccount } from "@/lib/loja/conta";
import { estimate, formatCents, formatInstallments } from "@/lib/loja/estimativa";
import { shippingFor } from "@/lib/loja/frete";
import { fallbackMessage, orderMessage, whatsappUrl } from "@/lib/loja/pedido-whatsapp";
import type { OrderDto, VoucherCheckDto } from "@/lib/loja/tipos";
import { promo } from "@/content/promocao";
import { portraitsOnSale } from "@/content/quadros";
import { site } from "@/content/site";
import { hasWhatsApp } from "@/lib/contato";
import { PromoNudge } from "./PromoNudge";
import { PayButton } from "./PayButton";
import { aiAcknowledgement, aiTermsHref } from "@/content/ia";
import { useConfig } from "@/lib/loja/useConfig";
import { VoucherField } from "./VoucherField";
import { forgetVoucher, useSavedVoucher } from "@/lib/loja/voucher-guardado";

// ───────── Item do carrinho ─────────

type Preview = { status: "loading" } | { status: "ok"; imageUrl?: string } | { status: "gone" };

function CartItemRow({
  item,
  unitCents,
  tag,
  unavailable,
  onRemove,
  onGone,
}: {
  item: CartItem;
  unitCents: number | null;
  /** O desconto da promoção neste item. */
  tag?: string;
  /**
   * Produto fora de venda guardado num carrinho antigo (quadro pausado ou cor que
   * saiu da loja): o aviso de que precisa sair do carrinho.
   */
  unavailable?: string;
  onRemove: () => void;
  onGone: (id: string) => void;
}) {
  const [preview, setPreview] = useState<Preview>({ status: "loading" });

  // o link da imagem é temporário: pede um novo ao servidor a cada visita
  useEffect(() => {
    let active = true;
    api
      .getPreview(item.previewId)
      .then((p) => {
        if (!active) return;
        if (p.status === "ready") setPreview({ status: "ok", imageUrl: fileUrl(p.imageUrl) });
        else {
          setPreview({ status: "gone" });
          onGone(item.id);
        }
      })
      .catch((error) => {
        if (!active) return;
        if (error instanceof ApiError && error.status === 404) {
          setPreview({ status: "gone" });
          onGone(item.id);
        } else setPreview({ status: "ok" }); // sem rede: mostra sem a imagem
      });
    return () => {
      active = false;
    };
  }, [item.previewId, item.id, onGone]);

  const options = item.options;
  return (
    <Card as="li" className="flex gap-4 sm:gap-6">
      <div className="size-24 shrink-0 overflow-hidden rounded-soft bg-pearl sm:size-32">
        {preview.status === "ok" && preview.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview.imageUrl} alt={`Prévia: ${productLabel(options)}${options.petName ? ` de ${options.petName}` : ""}`} className="size-full object-contain" />
        ) : (
          <div className="grid size-full place-items-center p-2 text-center text-xs text-ink-soft">
            {preview.status === "loading" ? "Carregando…" : "Sem imagem"}
          </div>
        )}
      </div>
      <div className="grid min-w-0 flex-1 content-start gap-1">
        <h3 className="font-display text-xl font-extrabold">
          {productLabel(options)} {options.petName ? `de ${options.petName}` : "do seu pet"}
        </h3>
        <p className="text-ink-soft">
          {productDetails(options)}
        </p>
        <p className="font-semibold">{formatCents(unitCents)}</p>
        {tag && (
          <p className="w-fit rounded-full bg-gold-mist px-3 py-0.5 text-sm font-bold text-gold-deep">{tag}</p>
        )}
        {unavailable && (
          <p role="alert" className="text-sm font-semibold text-danger">
            {unavailable}
          </p>
        )}
        {preview.status === "gone" && (
          <p role="alert" className="text-sm font-semibold text-danger">
            Esta prévia expirou. Remova o item e gere uma nova prévia.
          </p>
        )}
        <div className="mt-2">
          <Button variant="ghost" size="sm" icon={<TrashIcon />} onClick={onRemove}>
            Remover<span className="sr-only"> {productLabel(options)} {options.petName ?? ""} do carrinho</span>
          </Button>
        </div>
      </div>
    </Card>
  );
}

// ───────── Pedido enviado ─────────

function Sent({ order, token, payError }: { order: OrderDto; token: string; items: CartItem[]; payError?: string }) {
  const trackUrl = `${window.location.origin}/pedido?c=${order.code}&t=${token}`;
  const message = orderMessage({
    code: order.code,
    items: order.items,
    estimateCents: order.estimateCents,
    trackUrl,
    discountCents: order.discountCents,
    voucherCode: order.voucherCode,
    voucherDiscountCents: order.voucherDiscountCents,
    shipping: order.shipping,
  });
  const header = (
    <>
      <Alert tone="success">Pedido registrado!</Alert>
      <div>
        <p className="text-ink-soft">O código do seu pedido é</p>
        <p className="font-display text-5xl font-extrabold text-pink-deep">{order.code}</p>
      </div>
    </>
  );
  const myOrders = (
    <Link href="/meus-pedidos" className="font-semibold text-pink-deep underline underline-offset-4">
      Meus pedidos
    </Link>
  );
  // pedido da conta do dono, sem pagamento: já entrou confirmado
  if (order.status === "confirmed" && !order.payment) {
    return (
      <div className="mx-auto grid max-w-2xl gap-6 text-center">
        {header}
        <p className="text-lead text-ink-soft">
          Conta do dono: o pedido já entrou como <strong>Confirmado</strong>, sem pagamento, e está no painel pronto para a
          produção.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Button href="/admin" size="lg">
            Abrir o painel
          </Button>
          <Button href={`/pedido?c=${order.code}&t=${token}`} variant="secondary" size="lg">
            Ver o pedido
          </Button>
        </div>
      </div>
    );
  }

  // pagamento pelo site: o próximo passo é pagar (o carrinho tentou abrir e não conseguiu)
  if (order.canPay) {
    return (
      <div className="mx-auto grid max-w-2xl gap-6 text-center">
        {header}
        <p className="text-lead text-ink-soft">
          Falta pagar {formatCents(order.estimateCents)}
          {order.shipping ? ", já com o frete," : ""} pelo Mercado Pago, no Pix ou no cartão.
        </p>
        <div className="mx-auto w-full max-w-sm">
          <PayButton code={order.code} token={token} initialError={payError} />
        </div>
        <div className="flex flex-wrap justify-center gap-3">
          <Button href={`/pedido?c=${order.code}&t=${token}`} variant="secondary" size="md">
            Ver o pedido
          </Button>
        </div>
        <p className="text-sm text-ink-soft">O pedido também fica em {myOrders}, onde dá para pagar depois.</p>
      </div>
    );
  }

  // sem pagamento pelo site (desligado na loja ou valor a combinar): o plano B é o
  // WhatsApp da loja; sem ele, o dono vê o pedido no painel e fala com o cliente
  const sendUrl = whatsappUrl(message);
  return (
    <div className="mx-auto grid max-w-2xl gap-6 text-center">
      {header}
      <p className="text-lead text-ink-soft">
        {sendUrl
          ? "Falta só um passo: toque no botão abaixo e envie o pedido pelo WhatsApp. Lá combinamos o pagamento com você."
          : "Recebemos o seu pedido. Vamos falar com você pelo celular que você informou, ou pelo e-mail da sua conta, para combinar o pagamento."}
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        {sendUrl && (
          <Button href={sendUrl} size="lg">
            Enviar o pedido pelo WhatsApp
          </Button>
        )}
        <Button href={`/pedido?c=${order.code}&t=${token}`} variant={sendUrl ? "secondary" : "primary"} size="lg">
          Ver o pedido
        </Button>
      </div>
      <p className="text-sm text-ink-soft">
        Guarde o código. O pedido também fica em <Link href="/meus-pedidos" className="font-semibold text-pink-deep underline underline-offset-4">Meus pedidos</Link>, na sua conta, em qualquer aparelho.
      </p>
    </div>
  );
}

// ───────── Carrinho ─────────

type Errors = EntregaErrors & Partial<Record<"name" | "phone" | "aiAck" | "consent", string>>;

/** Link para uma página legal, numa aba nova (o carrinho não se perde). */
function LegalLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} target="_blank" className="font-semibold text-pink-deep underline underline-offset-4">
      {children}
      <span className="sr-only"> (abre em nova aba)</span>
    </Link>
  );
}

export function CartView() {
  const cart = useCart();
  const history = useOrderHistory();
  const { status, user } = useAccount();

  // o nome já vem da conta; só vira "do formulário" quando a pessoa digita
  const [typedName, setName] = useState<string>();
  const name = typedName ?? user?.name ?? "";
  const [phone, setPhone] = useState("");
  const [entrega, setEntrega] = useState<EntregaValues>(EMPTY_ENTREGA);
  const [notes, setNotes] = useState("");
  // o cliente confirma que entendeu que a escultura é feita com IA (não é uma cópia exata)
  const [aiAck, setAiAck] = useState(false);
  const [consent, setConsent] = useState(false);
  // conta do dono: o pedido sai sem pagamento (já confirmado), a não ser que ele queira testar o pagamento
  const isOwner = Boolean(user?.isAdmin);
  const [ownerCharge, setOwnerCharge] = useState(false);
  // depois da primeira tentativa de envio os erros acompanham o que a pessoa digita (somem ao corrigir)
  const [attempted, setAttempted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [failure, setFailure] = useState<{ message: string; offerFallback: boolean }>();
  const [gone, setGone] = useState<string[]>([]);
  const [sent, setSent] = useState<{ order: OrderDto; token: string; items: CartItem[]; payError?: string }>();
  // indo para o Mercado Pago: a tela fica no "abrindo" até a página dele carregar
  const [redirecting, setRedirecting] = useState(false);
  const config = useConfig();
  const [voucher, setVoucher] = useState<VoucherCheckDto>();
  const formRef = useRef<HTMLFormElement>(null);

  // voucher que veio pelo link do dono: o carrinho aplica sozinho (o servidor confere)
  const saved = useSavedVoucher();
  const [savedError, setSavedError] = useState<string>();
  const tried = useRef<string | null>(null);
  const hasSculpture = cart.items.some((i) => i.options.productType !== "quadro");
  useEffect(() => {
    if (!saved || voucher || !user || !hasSculpture || tried.current === saved) return;
    tried.current = saved;
    api
      .checkVoucher(saved)
      .then((ok) => {
        setVoucher(ok);
        setSavedError(undefined);
      })
      .catch((error) => {
        // código que não vale mais sai deste aparelho; sem rede, fica para digitar depois
        if (error instanceof ApiError && error.code.startsWith("voucher_")) forgetVoucher();
        setSavedError(
          `Não deu para usar o voucher ${saved}: ${error instanceof ApiError ? error.message : "confira a internet e digite o código abaixo."}`,
        );
      });
  }, [saved, voucher, user, hasSculpture]);

  const markGone = useCallback((id: string) => setGone((current) => (current.includes(id) ? current : [...current, id])), []);

  if (redirecting) return <Loading>Abrindo o pagamento no Mercado Pago…</Loading>;
  if (sent) return <Sent {...sent} />;

  // as prévias do carrinho são da conta: sem login não dá para ver nem enviar
  if (cart.count > 0 && status === "loading") return <Loading>Carregando o carrinho…</Loading>;
  if (cart.count > 0 && status === "ready" && !user) {
    return (
      <LoginPrompt
        title="Entre para ver o seu carrinho"
        text="As suas prévias ficam guardadas na sua conta. Faça login para ver o carrinho e enviar o pedido."
        className="mx-auto max-w-2xl"
      />
    );
  }

  if (cart.count === 0) {
    return (
      <div className="mx-auto grid max-w-md justify-items-center gap-4 text-center">
        <p className="font-display text-2xl font-extrabold">Seu carrinho está vazio</p>
        <p className="text-ink-soft">
          {portraitsOnSale ? "Crie uma escultura ou um quadro do seu pet para começar." : "Crie a escultura do seu pet para começar."}
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Button href="/personalizar">Criar escultura</Button>
          {portraitsOnSale && <Button href="/quadros/personalizar" variant="secondary">Criar meu quadro</Button>}
        </div>
      </div>
    );
  }

  const sculptures = cart.items.filter((i) => i.options.productType !== "quadro");
  // guardado no carrinho antes de sair de venda (quadro pausado, cor que saiu da
  // loja): o servidor recusaria o pedido, então o item precisa sair
  const unavailableReason = (item: CartItem): string | undefined => {
    if (!portraitsOnSale && item.options.productType === "quadro") {
      return "Os quadros ainda não estão à venda. Remova este item para enviar o pedido.";
    }
    const retired = retiredColor(item.options);
    return retired ? `${retiredColorMessage(retired)} Remova este item para enviar o pedido.` : undefined;
  };
  const unavailableItem = cart.items.find((item) => unavailableReason(item));
  // o desconto do voucher vale só com escultura no carrinho (o servidor recusa sem)
  const voucherApplies = !!voucher && sculptures.length > 0;
  const totals = estimate(cart.items.map((i) => i.options), undefined, undefined, { voucher: voucherApplies });
  const subtotal = totals.unitCents.every((u) => u !== null)
    ? (totals.unitCents as number[]).reduce((sum, u) => sum + u, 0)
    : null;
  const tagOf = (index: number) =>
    totals.discountedIndexes.includes(index) && promo ? `${promo.pct}% de desconto (2ª escultura)` : undefined;
  // frete pela tabela, assim que o CEP fica completo (o servidor recalcula ao gravar)
  const shipping = shippingFor(entrega.delivery, entrega.cep);
  const waitingCep = entrega.delivery === "entrega" && !shipping;
  const grandTotal = totals.totalCents === null ? null : totals.totalCents + (shipping?.cents ?? 0);
  // o dono pede sem pagar (a não ser que marque "cobrar pelo Mercado Pago" para testar)
  const ownerFree = isOwner && !ownerCharge;
  // pagamento pelo site: ligado na loja e o pedido tem valor (quadro "a combinar" não tem)
  const payNow = !ownerFree && !!config?.payments && grandTotal !== null && (grandTotal > 0 || waitingCep);
  const installments = formatInstallments(grandTotal);

  function validate(): Errors {
    const next: Errors = {};
    if (name.trim().length < 2) next.name = "Informe o nome de quem vai receber.";
    const digits = phone.replace(/\D/g, "");
    if (digits.length < 10 || digits.length > 13) next.phone = "Informe o celular com DDD (ex.: 19 99999-1234).";
    Object.assign(next, validateEntrega(entrega));
    if (!aiAck && !isOwner) next.aiAck = "Confirme que entendeu como a escultura é feita para enviar o pedido.";
    if (!consent && !isOwner) next.consent = "Aceite os termos de uso e a política de privacidade para enviar o pedido.";
    return next;
  }
  const errors: Errors = attempted ? validate() : {};

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setFailure(undefined);
    const found = validate();
    setAttempted(true);
    if (Object.keys(found).length) {
      // leva o foco ao primeiro campo com erro (depois que o React mostrar o erro)
      requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    if (cart.items.some((item) => gone.includes(item.id))) {
      setFailure({ message: "Remova do carrinho os itens com a prévia expirada.", offerFallback: false });
      return;
    }
    if (unavailableItem) {
      setFailure({
        message: unavailableItem.options.productType === "quadro"
          ? "Os quadros ainda não estão à venda: remova o quadro do carrinho para enviar o pedido."
          : "Uma escultura do carrinho está numa cor que saiu da loja: remova o item para enviar o pedido.",
        offerFallback: false,
      });
      return;
    }
    if (voucher && !voucherApplies) {
      setFailure({ message: "O voucher vale desconto nas esculturas: adicione uma escultura ao carrinho ou remova o voucher.", offerFallback: false });
      return;
    }

    setSubmitting(true);
    try {
      const items = cart.items;
      const { order, token } = await api.createOrder({
        previewIds: items.map((i) => i.previewId),
        customer: {
          name: name.trim(),
          phone: phone.trim(),
          delivery: entrega.delivery,
          address: entrega.delivery === "entrega" ? toAddress(entrega) : undefined,
          notes: notes.trim() || undefined,
        },
        consent: true,
        voucherCode: voucher?.code,
        ...(isOwner ? { skipPayment: !ownerCharge } : {}),
      });
      history.add({ code: order.code, token, createdAt: order.createdAt, itemCount: order.items.length });
      cart.clear();
      if (order.voucherCode) forgetVoucher();
      if (order.canPay) {
        // o pedido já está gravado: se o pagamento não abrir, a tela seguinte deixa tentar de novo
        try {
          const { url } = await api.payOrder(order.code, token);
          setRedirecting(true);
          window.location.assign(url);
          return;
        } catch (error) {
          setSent({
            order,
            token,
            items,
            payError: error instanceof ApiError ? error.message : "Não foi possível abrir o pagamento agora. Tente de novo.",
          });
          return;
        }
      }
      setSent({ order, token, items });
    } catch (error) {
      if (error instanceof ApiError && error.code === "login_required") void account.refresh(); // sessão vencida: o carrinho pede o login
      const offline = !(error instanceof ApiError) || error.status === 0 || error.status >= 500;
      // voucher recusado na hora do pedido (esgotou, venceu…): sai do carrinho e o total volta ao normal
      const voucherRefused = error instanceof ApiError && error.code.startsWith("voucher_");
      if (voucherRefused) setVoucher(undefined);
      setFailure({
        message: error instanceof ApiError
          ? voucherRefused
            ? `${error.message} Tiramos o voucher do pedido: confira o total e envie de novo, se quiser.`
            : error.message
          : "Não foi possível enviar o pedido.",
        offerFallback: offline,
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_24rem] lg:items-start">
      <div className="grid gap-6">
      <ul className="grid gap-4" aria-label="Itens no carrinho">
        {cart.items.map((item, index) => (
          <CartItemRow
            key={item.id}
            item={item}
            unitCents={totals.unitCents[index] ?? null}
            tag={tagOf(index)}
            unavailable={unavailableReason(item)}
            onRemove={() => cart.remove(item.id)}
            onGone={markGone}
          />
        ))}
        <li className="flex flex-wrap gap-2">
          <Button href="/personalizar" variant="ghost">
            + Criar uma escultura
          </Button>
          {portraitsOnSale && (
            <Button href="/quadros/personalizar" variant="ghost">
              + Criar um quadro
            </Button>
          )}
        </li>
      </ul>
      <PromoNudge paidSculptures={sculptures.length} discountCents={totals.discountCents} />
      </div>

      <form
        ref={formRef}
        onSubmit={submit}
        noValidate
        className="grid gap-5 rounded-card border border-line border-t-4 border-t-gold bg-white p-5 shadow-soft sm:p-6"
      >
        <h2 className="font-display text-2xl font-extrabold">Enviar o pedido</h2>

        <div className="grid gap-1 border-b border-line pb-4">
          {subtotal !== null && (
            <p className="flex justify-between text-sm text-ink-soft">
              <span>Subtotal</span>
              <span>{formatCents(subtotal)}</span>
            </p>
          )}
          {totals.discountCents > 0 && (
            <p className="flex justify-between gap-3 text-sm text-ink-soft">
              <span>Desconto da 2ª escultura{promo ? ` (${promo.pct}%)` : ""}</span>
              <span className="whitespace-nowrap">− {formatCents(totals.discountCents)}</span>
            </p>
          )}
          {voucher && totals.voucherDiscountCents > 0 && (
            <p className="flex justify-between gap-3 text-sm text-ink-soft">
              <span>Voucher {voucher.code} ({voucher.pct}%)</span>
              <span className="whitespace-nowrap">− {formatCents(totals.voucherDiscountCents)}</span>
            </p>
          )}
          <p className="flex justify-between gap-3 text-sm text-ink-soft">
            {entrega.delivery === "retirada" ? (
              <>
                <span>Retirada com a loja</span>
                <span className="whitespace-nowrap">Sem frete</span>
              </>
            ) : shipping ? (
              <>
                <span>Frete ({shipping.label})</span>
                <span className="whitespace-nowrap">{formatCents(shipping.cents)}</span>
              </>
            ) : (
              <>
                <span>Frete</span>
                <span className="whitespace-nowrap">informe o CEP</span>
              </>
            )}
          </p>
          <p className="flex justify-between text-lg">
            <span>{waitingCep ? "Total sem o frete" : "Total"}</span>
            <strong>{formatCents(grandTotal)}</strong>
          </p>
          <p className="text-sm text-ink-soft">
            {ownerFree
              ? "Conta do dono: o pedido entra direto como Confirmado, sem pagamento."
              : grandTotal === null
              ? "O valor final e o pagamento são combinados com você depois do pedido."
              : payNow
                ? `${waitingCep ? "O frete aparece quando você digitar o CEP. " : ""}Pague pelo Mercado Pago: à vista no Pix${installments ? ` ou ${installments} no cartão` : " ou no cartão"}.`
                : `${installments ? `À vista ou ${installments}. ` : ""}A forma de pagamento é combinada com você depois do pedido.`}
          </p>
        </div>

        {savedError && !voucher && <Alert tone="info">{savedError}</Alert>}
        <VoucherField
          applied={voucher}
          onApply={setVoucher}
          onRemove={() => {
            setVoucher(undefined);
            forgetVoucher();
          }}
          hasSculpture={sculptures.length > 0}
        />

        <TextField
          label="Nome de quem vai receber"
          name="name"
          autoComplete="name"
          required
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={errors.name}
        />
        <TextField
          label="Celular (WhatsApp)"
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          required
          maxLength={20}
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          error={errors.phone}
          hint={
            payNow || ownerFree
              ? "Com DDD. Só para avisos sobre o pedido e a entrega, se precisar."
              : "Com DDD. É por ele que combinamos o pagamento."
          }
        />
        <EntregaForm value={entrega} onChange={(patch) => setEntrega((now) => ({ ...now, ...patch }))} errors={errors} />
        <TextAreaField
          label="Observações"
          name="notes"
          optional
          maxLength={500}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
        {isOwner ? (
          <div className="grid gap-3 rounded-soft bg-gold-mist p-4">
            <p className="text-sm font-bold">Conta do dono</p>
            <p className="text-sm text-ink-soft">
              {ownerCharge
                ? "O pedido vai para o Mercado Pago como o de um cliente: use para testar o pagamento."
                : "Sem pagamento: o pedido entra direto como Confirmado, pronto para a produção."}
            </p>
            {config?.payments && (
              <CheckboxField
                checked={ownerCharge}
                onChange={(e) => setOwnerCharge(e.target.checked)}
                label="Cobrar pelo Mercado Pago (para testar o pagamento)"
              />
            )}
          </div>
        ) : (
          <div className="grid gap-3">
            {/* aceite à parte e em destaque: a peça é feita com IA e não é uma cópia exata do pet */}
            <CheckboxField
              checked={aiAck}
              onChange={(e) => setAiAck(e.target.checked)}
              error={errors.aiAck}
              label={
                <>
                  {aiAcknowledgement}{" "}
                  <LegalLink href={aiTermsHref}>Saiba mais</LegalLink>
                </>
              }
            />
            <CheckboxField
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              error={errors.consent}
              label={
                <>
                  Li e aceito os <LegalLink href="/termos-de-uso">termos de uso</LegalLink>, a{" "}
                  <LegalLink href="/politica-de-privacidade">política de privacidade</LegalLink> e as regras de{" "}
                  <LegalLink href="/trocas-e-devolucoes">trocas e devoluções</LegalLink>.
                </>
              }
            />
          </div>
        )}

        {failure && (
          <div className="grid gap-3">
            <Alert>{failure.message}</Alert>
            {failure.offerFallback && (
              <ContactButton
                variant="secondary"
                size="md"
                message={fallbackMessage(cart.items.map((i) => i.options), voucher?.code)}
                subject={`Pedido pelo site (${site.shortName})`}
              >
                {hasWhatsApp ? "Enviar só pelo WhatsApp" : "Enviar o pedido por e-mail"}
              </ContactButton>
            )}
          </div>
        )}

        <Button type="submit" size="lg" disabled={submitting} icon={<ArrowRightIcon className="text-lg" />} iconPosition="end">
          {submitting
            ? "Enviando…"
            : ownerFree
              ? "Criar pedido sem pagamento"
              : payNow
                ? `Enviar pedido e pagar${!waitingCep && grandTotal ? ` ${formatCents(grandTotal)}` : ""}`
                : "Enviar pedido"}
        </Button>
        {submitting && <Loading>Registrando o pedido…</Loading>}
      </form>
    </div>
  );
}
