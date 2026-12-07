"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { SelectField, TextAreaField, TextField } from "@/components/ui/Field";
import { Lightbox, type LightboxImage } from "@/components/ui/Lightbox";
import { Alert, Loading, StatusBadge, Timeline, formatDateTime } from "@/components/ui/Status";
import { DownloadIcon } from "@/components/ui/icons";
import { RETIRED_SPEC_NOTE, isVoucherGift, productDetails, productLabel, sculptureSpec, sculptureSpecText } from "@/lib/loja/produtos";
import { site } from "@/content/site";
import { ApiError, api, fileUrl } from "@/lib/loja/api";
import { formatCents } from "@/lib/loja/estimativa";
import {
  DELIVERY_LABEL,
  NAME_SIDES,
  NAME_SIDE_LABEL,
  ORDER_STATUS_LABEL,
  ORDER_TRANSITIONS,
  PAYMENT_STATUS_LABEL,
  formatAddress,
  formatPhone,
  paymentMethodLabel,
  type AdminOrderDto,
  type AdminOrderItemDto,
  type ModelDto,
  type ModelNameDto,
  type NameSide,
  type OrderStatus,
} from "@/lib/loja/tipos";
import { useConfig } from "@/lib/loja/useConfig";
import { AdminBar, lostAccess, useAdmin } from "./AdminGate";

/** Texto do botão para ir a cada status. */
const ACTION: Record<OrderStatus, string> = {
  new: "Reabrir pedido",
  confirmed: "Confirmar pedido",
  in_production: "Iniciar produção",
  ready: "Marcar como pronto",
  delivered: "Marcar como entregue",
  canceled: "Cancelar pedido",
};

function whatsappTo(phone: string, message: string): string {
  const digits = phone.replace(/\D/g, "");
  const full = digits.length <= 11 ? `55${digits}` : digits;
  return `https://wa.me/${full}?text=${encodeURIComponent(message)}`;
}

/** Os dados de envio em texto puro, prontos para colar numa etiqueta ou numa mensagem. */
function shippingText(order: AdminOrderDto): string {
  const lines = [`Pedido ${order.code}`, `Destinatário: ${order.customerName ?? "—"}`];
  if (order.customerPhone) lines.push(`WhatsApp: ${formatPhone(order.customerPhone)}`);
  if (order.deliveryMethod === "retirada") lines.push("Retirada com a loja (sem envio)");
  else if (order.address) lines.push(formatAddress(order.address));
  return lines.join("\n");
}

// ───────── Ficha de produção de uma escultura ─────────

/**
 * O que a oficina precisa saber para produzir a peça, em destaque: a cor (com o
 * carretel certo), o tamanho, o tipo e o nome da base. Dá para copiar em texto.
 */
function ProductionSheet({
  code,
  position,
  item,
  notes,
  voucherCode,
}: {
  code: string;
  position: string;
  item: AdminOrderItemDto;
  notes?: string;
  voucherCode?: string;
}) {
  const [copy, setCopy] = useState<"idle" | "done" | "failed">("idle");
  const spec = sculptureSpec(item);
  const height = spec.heightCm && !/cm/.test(spec.sizeLabel) ? ` · ${spec.heightCm} cm de altura` : "";
  const text = sculptureSpecText(spec, `Pedido ${code} · ${position}`, notes);

  async function copyText() {
    try {
      await navigator.clipboard.writeText(text);
      setCopy("done");
    } catch {
      setCopy("failed");
    }
  }

  const label = "text-xs font-semibold uppercase tracking-wide text-ink-soft";
  return (
    <section aria-label={`Ficha de produção: ${position}`} className="grid gap-4 rounded-soft border-2 border-navy/20 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-semibold">Ficha de produção</h4>
        <Button size="sm" variant="secondary" onClick={() => void copyText()}>
          Copiar ficha
        </Button>
      </div>
      <dl className="grid gap-4 sm:grid-cols-2">
        <div className="flex items-center gap-3 sm:col-span-2">
          <span
            aria-hidden="true"
            className="size-11 shrink-0 rounded-full border border-line shadow-soft"
            style={{ background: spec.swatch }}
          />
          <div className="grid">
            <dt className={label}>Cor do filamento</dt>
            <dd className="text-xl font-extrabold">
              {spec.colorLabel}
              {spec.finish && <span className="text-base font-normal text-ink-soft"> · {spec.finish}</span>}
            </dd>
            {spec.filament && <dd className="text-sm text-ink-soft">{spec.filament}</dd>}
            {spec.retired && <dd className="text-sm font-semibold text-danger">{RETIRED_SPEC_NOTE}</dd>}
          </div>
        </div>
        <div className="grid">
          <dt className={label}>Nome na base</dt>
          <dd className="text-xl font-extrabold tracking-wide">{spec.name || <span className="font-normal text-ink-soft">Sem nome</span>}</dd>
        </div>
        <div className="grid">
          <dt className={label}>Tamanho</dt>
          <dd className="font-semibold">
            {spec.sizeLabel}
            {height}
          </dd>
        </div>
        <div className="grid">
          <dt className={label}>Tipo</dt>
          <dd className="font-semibold">{spec.poseLabel}</dd>
        </div>
        {spec.gift && (
          <div className="grid">
            <dt className={label}>Presente</dt>
            <dd className="font-semibold">Voucher{voucherCode ? ` ${voucherCode}` : ""} (sem custo para o cliente)</dd>
          </div>
        )}
        {notes && (
          <div className="grid sm:col-span-2">
            <dt className={label}>Observação do cliente</dt>
            <dd>{notes}</dd>
          </div>
        )}
      </dl>
      <p role="status" className="text-sm font-semibold text-navy empty:hidden">
        {copy === "done" && "Ficha copiada."}
        {copy === "failed" && "Não deu para copiar: selecione o texto e copie manualmente."}
      </p>
    </section>
  );
}

// ───────── O nome do pet na base do arquivo 3D ─────────

/**
 * O Meshy não reproduz letras, então o servidor grava o nome na base do STL.
 * Aqui o dono vê onde ficou e pode trocar de lado ou tirar, sem custo.
 */
function NameOnBase({
  orderId,
  itemId,
  name,
  canceled,
  onModel,
}: {
  orderId: string;
  itemId: string;
  name: ModelNameDto;
  canceled: boolean;
  onModel: (itemId: string, model: ModelDto) => void;
}) {
  const current: NameSide | "nenhum" | undefined = name.state === "nenhum" ? "nenhum" : name.side;
  const [choice, setChoice] = useState<NameSide | "nenhum">(current ?? "frente");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [done, setDone] = useState(false);

  async function apply(side: NameSide | "nenhum" | "auto") {
    setBusy(true);
    setError(undefined);
    setDone(false);
    try {
      const model = await api.admin.setModelName(orderId, itemId, side);
      onModel(itemId, model);
      if (model.name?.side) setChoice(model.name.side);
      setDone(true);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Não deu para gravar o nome. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  const mm = (value: number) => String(value).replace(".", ",");
  return (
    <div className="grid gap-3 rounded-soft bg-white p-3 text-sm">
      <p>
        <span className="font-semibold">Nome na base: </span>
        <span className="font-extrabold tracking-wide">{name.text}</span>
      </p>
      {name.state === "gravado" && name.side && (
        <p className="text-ink-soft">
          Gravado em relevo no arquivo: {NAME_SIDE_LABEL[name.side].toLowerCase()}, com letras de {mm(name.letterMm ?? 0)} mm.
          {name.letterMm !== undefined && name.letterMm < 4 && " Letras pequenas: confira se a sua impressora consegue."}
        </p>
      )}
      {name.dropped?.length ? (
        <p className="text-ink-soft">Ficou de fora (a fonte não tem): {name.dropped.join(" ")}</p>
      ) : null}
      {name.state === "manual" && (
        <Alert tone="info">
          O nome não foi gravado no arquivo. {name.problem} Escolha outro lado abaixo ou acrescente o nome no fatiador
          (ferramenta de texto).
        </Alert>
      )}
      {name.state === "nenhum" && <p className="text-ink-soft">Você tirou o nome deste arquivo.</p>}
      {name.state === "pendente" ? (
        <div className="grid gap-2">
          <p className="text-ink-soft">Este arquivo foi gerado antes da gravação automática: o nome ainda não está nele.</p>
          {!canceled && (
            <div>
              <Button size="sm" onClick={() => void apply("auto")} disabled={busy}>
                {busy ? "Gravando…" : "Gravar o nome na base"}
              </Button>
            </div>
          )}
        </div>
      ) : (
        !canceled && (
          <div className="flex flex-wrap items-end gap-2">
            <SelectField
              label="Onde vai o nome"
              value={choice}
              onChange={(e) => setChoice(e.target.value as NameSide | "nenhum")}
              className="min-w-64"
            >
              {NAME_SIDES.map((side) => (
                <option key={side} value={side}>
                  {NAME_SIDE_LABEL[side]}
                </option>
              ))}
              <option value="nenhum">Sem nome</option>
            </SelectField>
            <Button size="sm" variant="secondary" onClick={() => void apply(choice)} disabled={busy || choice === current}>
              {busy ? "Gravando…" : "Aplicar"}
            </Button>
          </div>
        )
      )}
      <p className="text-ink-soft">Mudar o nome não custa nada: o arquivo é refeito aqui, sem usar o Meshy. Depois baixe o STL de novo.</p>
      <p role="status" className="font-semibold text-navy empty:hidden">
        {done && "Pronto: o STL já está com a mudança."}
      </p>
      {error && <Alert>{error}</Alert>}
    </div>
  );
}

// ───────── Arquivo de impressão de um item ─────────

/**
 * O passo que o dono controla: transformar a prévia que o cliente aprovou em um
 * arquivo 3D para a impressora. Gerar custa dinheiro no provedor, então pede
 * confirmação antes (também ao gerar de novo). Enquanto gera, mostra o andamento.
 */
function ModelPanel({
  orderId,
  orderStatus,
  item,
  demo,
  providerName,
  onModel,
}: {
  orderId: string;
  orderStatus: OrderStatus;
  item: AdminOrderItemDto;
  demo: boolean;
  providerName?: string;
  onModel: (itemId: string, model: ModelDto) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string>();
  const { model } = item;
  const canceled = orderStatus === "canceled";
  const name = item.petName ?? "o pet";

  async function start(regenerate: boolean) {
    setBusy(true);
    setError(undefined);
    try {
      onModel(item.id, await api.admin.startModel(orderId, item.id, { regenerate }));
      setConfirming(false);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Não foi possível pedir o arquivo 3D.");
    } finally {
      setBusy(false);
    }
  }

  const running = model.status === "queued" || model.status === "processing";
  const regenerate = model.status === "ready";
  const provider = model.provider ?? providerName;

  return (
    <section aria-label={`Arquivo 3D de ${name}`} className="grid gap-4 rounded-soft bg-pearl p-4">
      <div className="flex flex-wrap items-start gap-4">
        {item.imageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={fileUrl(item.imageUrl)} alt="" className="size-16 shrink-0 rounded-soft bg-white object-cover" />
        )}
        <div className="grid min-w-0 flex-1 gap-0.5">
          <h4 className="font-semibold">Arquivo para a impressora 3D</h4>
          <p className="text-sm text-ink-soft">
            Sai da prévia que o cliente aprovou
            {item.heightCm ? `, na altura de ${item.heightCm} cm` : ""}.
            {provider ? ` Gerado por ${provider}.` : ""}
          </p>
          {!!model.costCents && (
            <p className="text-sm text-ink-soft">Custo até agora: {formatCents(model.costCents)}</p>
          )}
        </div>
      </div>

      {model.status === "none" && !confirming && (
        <div className="grid gap-2">
          {canceled ? (
            <p className="text-sm text-ink-soft">Este pedido está cancelado: reabra o pedido para gerar o arquivo.</p>
          ) : !item.imageUrl ? (
            <p className="text-sm text-ink-soft">Este item não tem uma prévia aprovada para virar arquivo 3D.</p>
          ) : (
            <>
              {orderStatus === "new" && (
                <p className="text-sm text-ink-soft">
                  Dica: gere depois de confirmar o pedido com o cliente, porque esta etapa tem custo.
                </p>
              )}
              <div>
                <Button size="sm" onClick={() => setConfirming(true)}>
                  Gerar arquivo 3D
                </Button>
              </div>
            </>
          )}
        </div>
      )}

      {running && (
        <div className="grid gap-2" aria-live="polite">
          {typeof model.progress === "number" ? (
            <>
              <div
                role="progressbar"
                aria-label={`Gerando o arquivo 3D de ${name}`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(model.progress)}
                className="h-3 overflow-hidden rounded-full bg-white"
              >
                <div
                  className="h-full rounded-full bg-navy transition-[width] duration-500"
                  style={{ width: `${Math.max(4, Math.min(100, model.progress))}%` }}
                />
              </div>
              <p className="text-sm text-ink-soft">
                {model.status === "queued" ? "Na fila…" : `Gerando o arquivo 3D… ${Math.round(model.progress)}%`}
              </p>
            </>
          ) : (
            <Loading>{model.status === "queued" ? "Na fila…" : "Gerando o arquivo 3D…"}</Loading>
          )}
          <p className="text-sm text-ink-soft">Pode levar alguns minutos. Você pode sair desta página: o arquivo continua sendo gerado.</p>
        </div>
      )}

      {model.status === "failed" && !confirming && (
        <div className="grid gap-2">
          <Alert>{model.errorMessage ?? "A geração do arquivo 3D falhou."}</Alert>
          {!canceled && (
            <div>
              <Button size="sm" onClick={() => setConfirming(true)}>
                Tentar de novo
              </Button>
            </div>
          )}
        </div>
      )}

      {model.status === "ready" && !confirming && (
        <div className="grid gap-3">
          <div className="flex flex-wrap gap-2">
            {model.stlUrl && (
              <Button href={fileUrl(model.stlUrl)} size="sm" icon={<DownloadIcon />} download>
                Baixar STL (impressão)
              </Button>
            )}
          </div>
          {demo && (
            <p className="text-sm text-ink-soft">Arquivo de teste (modo demonstração): não é a escultura do pet.</p>
          )}
          {model.name && (
            <NameOnBase orderId={orderId} itemId={item.id} name={model.name} canceled={canceled} onModel={onModel} />
          )}
          <details className="rounded-soft bg-white p-3 text-sm">
            <summary className="cursor-pointer py-2 font-semibold">Antes de imprimir</summary>
            <ul className="mt-2 grid list-disc gap-1 pl-5 text-ink-soft">
              <li>
                Abra o STL no fatiador (Bambu Studio, PrusaSlicer, Cura…) e confira a escala
                {item.heightCm ? `: a altura deve ficar perto de ${item.heightCm} cm` : ""}.
              </li>
              {model.name && <li>Confira o nome na base: a grafia e o lado. O fatiador junta as letras e a base numa peça só.</li>}
              <li>Veja se a malha está fechada (sem buracos) e se orelhas, patas e rabo não ficaram finos demais.</li>
              <li>Confira se há uma base plana para apoiar na mesa. Se não houver, adicione uma no fatiador.</li>
            </ul>
          </details>
          {!canceled && (
            <div>
              <Button size="sm" variant="ghost" onClick={() => setConfirming(true)}>
                Gerar de novo
              </Button>
            </div>
          )}
        </div>
      )}

      {confirming && (
        <div role="group" aria-label="Confirmar a geração" className="grid gap-3 rounded-soft border-2 border-navy/40 bg-white p-4">
          <p className="font-semibold">
            {regenerate ? `Gerar o arquivo 3D de ${name} de novo?` : `Gerar o arquivo 3D de ${name}?`}
          </p>
          <p className="text-sm text-ink-soft">
            {regenerate
              ? "Isso cobra de novo no serviço de IA 3D e troca os arquivos atuais pelos novos."
              : "Isso usa o serviço de IA 3D e tem custo por arquivo."}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => void start(regenerate)} disabled={busy}>
              {busy ? "Pedindo…" : "Sim, gerar"}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setConfirming(false)} disabled={busy}>
              Cancelar
            </Button>
          </div>
        </div>
      )}

      {error && <Alert>{error}</Alert>}
    </section>
  );
}

// ───────── Produção terceirizada ─────────

function PortraitProductionPanel({ code, item, demo }: { code: string; item: AdminOrderItemDto; demo: boolean }) {
  const [copy, setCopy] = useState<"idle" | "done" | "failed">("idle");
  const specifications = [
    `Pedido ${code} · Item ${item.id}`,
    `Produto: ${productLabel(item)}`,
    `Pet: ${item.petName ?? "Sem nome na arte"}`,
    `Especificações: ${productDetails(item)}`,
    "Produção: impressão e montagem por parceiro.",
    "Conferir resolução, corte, cores e acabamento antes de imprimir.",
  ].join("\n");

  async function copySpecifications() {
    try {
      await navigator.clipboard.writeText(specifications);
      setCopy("done");
    } catch {
      setCopy("failed");
    }
  }

  return (
    <section aria-label={`Produção do quadro de ${item.petName ?? "seu pet"}`} className="grid gap-3 rounded-soft bg-pearl p-4">
      <h4 className="font-semibold">Quadro · produção terceirizada</h4>
      {demo && <Alert>Arte de demonstração: não representa o pet e não deve ser enviada para produção.</Alert>}
      <p className="text-sm text-ink-soft">
        Baixe a arte e a foto original acima e encaminhe ao parceiro com estas especificações.
        Confirme com ele a qualidade do arquivo, o acabamento e o prazo antes de iniciar a produção.
      </p>
      <pre className="whitespace-pre-wrap break-words rounded-soft bg-white p-3 font-sans text-sm">{specifications}</pre>
      <div>
        <Button size="sm" variant="secondary" onClick={() => void copySpecifications()}>
          Copiar especificações do quadro
        </Button>
      </div>
      <p role="status" className="text-sm font-semibold text-navy">
        {copy === "done" && "Especificações copiadas. Envie junto com os arquivos baixados."}
        {copy === "failed" && "Selecione as especificações acima e copie manualmente."}
      </p>
      <p className="text-sm text-ink-soft">
        Registre o fornecedor e a previsão de entrega nas anotações internas. Atualize o andamento do pedido quando o parceiro iniciar e concluir a produção.
      </p>
    </section>
  );
}

// ───────── Envio ─────────

/** Pagamento pelo site (Mercado Pago): o que o servidor conferiu lá, e o botão para conferir de novo. */
function PaymentCard({
  order,
  enabled,
  onOrder,
}: {
  order: AdminOrderDto;
  /** O pagamento pelo site está ligado na loja. */
  enabled: boolean;
  onOrder: (order: AdminOrderDto) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();
  const p = order.payment;
  if (!p && !enabled) return null;

  async function check() {
    setBusy(true);
    setMessage(undefined);
    try {
      const updated = await api.admin.syncPayment(order.id);
      onOrder(updated);
      setMessage(updated.payment ? "Conferido no Mercado Pago." : "Nenhum pagamento deste pedido no Mercado Pago.");
    } catch (e) {
      setMessage(e instanceof ApiError ? e.message : "Não foi possível conferir agora.");
    } finally {
      setBusy(false);
    }
  }

  const method = paymentMethodLabel(p?.method);
  const differs = p?.status === "approved" && p.paidCents !== undefined && p.paidCents !== order.estimateCents;
  return (
    <Card className="grid gap-3">
      <h2 className="font-display text-xl font-extrabold">Pagamento</h2>
      {p ? (
        <div className="grid gap-1">
          <p className={p.status === "approved" ? "font-bold text-navy" : "font-bold"}>
            {p.status === "approved" ? "✓ " : ""}
            {PAYMENT_STATUS_LABEL[p.status]}
          </p>
          <p className="text-sm">
            {formatCents(p.paidCents ?? null)}
            {method ? ` · ${method}` : ""}
            {p.installments && p.installments > 1 ? ` em ${p.installments}x` : ""}
            {p.paidAt ? ` · ${formatDateTime(p.paidAt)}` : ""}
          </p>
          {order.paymentId && <p className="text-sm text-ink-soft">Mercado Pago nº {order.paymentId}</p>}
          {differs && (
            <Alert>
              O valor pago ({formatCents(p.paidCents ?? null)}) é diferente do total do pedido ({formatCents(order.estimateCents)}).
              Confira antes de confirmar.
            </Alert>
          )}
        </div>
      ) : (
        <p className="text-sm text-ink-soft">
          {order.estimateCents
            ? "Ainda sem pagamento pelo site."
            : order.estimateCents === 0
              ? "Nada a pagar: presente do voucher, com retirada."
              : "Valor a combinar: este pedido não é pago pelo site."}
        </p>
      )}
      {enabled && (
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" variant="secondary" onClick={() => void check()} disabled={busy}>
            {busy ? "Conferindo…" : "Conferir no Mercado Pago"}
          </Button>
          {message && <span role="status" className="text-sm font-semibold text-navy">{message}</span>}
        </div>
      )}
    </Card>
  );
}

function ShippingCard({ order }: { order: AdminOrderDto }) {
  const [copy, setCopy] = useState<"idle" | "done" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copyText() {
    try {
      await navigator.clipboard.writeText(shippingText(order));
      setCopy("done");
    } catch {
      setCopy("failed");
    }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopy("idle"), 3000);
  }

  const pickup = order.deliveryMethod === "retirada";
  return (
    <Card className="grid gap-3">
      <h2 className="font-display text-xl font-extrabold">Envio</h2>

      <div className="grid gap-0.5">
        <p className="text-sm font-semibold text-ink-soft">
          {order.deliveryMethod ? DELIVERY_LABEL[order.deliveryMethod] : "Forma de entrega não informada"}
          {order.shipping ? ` · frete ${formatCents(order.shipping.cents)} (${order.shipping.label})` : ""}
        </p>
        <p className="font-semibold">{order.customerName ?? "—"}</p>
        {order.customerPhone && <p>{formatPhone(order.customerPhone)}</p>}
      </div>

      {order.address ? (
        <address className="whitespace-pre-line rounded-soft bg-pearl p-3 not-italic">{formatAddress(order.address)}</address>
      ) : pickup ? (
        <p className="rounded-soft bg-pearl p-3 text-sm">O cliente busca com a loja: não precisa de endereço.</p>
      ) : (
        <p className="rounded-soft bg-pearl p-3 text-sm text-ink-soft">
          Pedido sem endereço cadastrado{order.city ? ` (cidade: ${order.city})` : ""}. Combine pelo WhatsApp.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="secondary" onClick={() => void copyText()}>
          Copiar dados de envio
        </Button>
        {order.customerPhone && (
          <Button
            href={whatsappTo(
              order.customerPhone,
              `Olá${order.customerName ? `, ${order.customerName.split(" ")[0]}` : ""}! Aqui é da ${site.shortName}, sobre o seu pedido ${order.code}.`,
            )}
            size="sm"
            variant="secondary"
            target="_blank"
            rel="noopener"
          >
            Chamar no WhatsApp<span className="sr-only"> (abre em nova aba)</span>
          </Button>
        )}
      </div>
      <p role="status" className="min-h-5 text-sm font-semibold text-navy">
        {copy === "done" && "Copiado! É só colar."}
        {copy === "failed" && "Não deu para copiar: selecione o texto e copie à mão."}
      </p>

      {order.accountEmail && (
        <p className="border-t border-line pt-3 text-sm text-ink-soft">
          Conta do cliente: <span className="break-all font-semibold text-ink">{order.accountEmail}</span>
        </p>
      )}
      {order.notes && (
        <p className="rounded-soft bg-pearl p-3 text-sm">
          <span className="font-semibold">Observação do cliente:</span> {order.notes}
        </p>
      )}
      <div className="grid gap-1 border-t border-line pt-3">
        {order.discountCents > 0 && (
          <p className="flex justify-between gap-3 text-sm">
            <span className="text-ink-soft">Desconto da 2ª escultura</span>
            <span className="whitespace-nowrap">− {formatCents(order.discountCents)}</span>
          </p>
        )}
        {order.voucherCode && (
          <p className="flex justify-between gap-3 text-sm">
            <span className="text-ink-soft">
              Voucher{" "}
              <Link href={`/admin/vouchers?q=${encodeURIComponent(order.voucherCode)}`} className="font-semibold text-pink-deep underline underline-offset-4">
                {order.voucherCode}
              </Link>
            </span>
            <span className="whitespace-nowrap">
              {order.voucherDiscountCents > 0
                ? `− ${formatCents(order.voucherDiscountCents)}`
                : order.items.some(isVoucherGift)
                  ? "escultura de 10 cm grátis" // pedidos de antes de 07/12/2026
                  : "sem desconto"}
            </span>
          </p>
        )}
        {order.shipping && (
          <p className="flex justify-between gap-3 text-sm">
            <span className="text-ink-soft">Frete ({order.shipping.label})</span>
            <span className="whitespace-nowrap">{formatCents(order.shipping.cents)}</span>
          </p>
        )}
        <p className="flex justify-between">
          <span className="text-ink-soft">Total do pedido</span>
          <strong>{formatCents(order.estimateCents)}</strong>
        </p>
      </div>
    </Card>
  );
}

// ───────── Pedido ─────────

export function OrderDetail() {
  const params = useSearchParams();
  const id = params.get("id");
  const { expire } = useAdmin();
  const config = useConfig();

  const [order, setOrder] = useState<AdminOrderDto>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [adminNotes, setAdminNotes] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [lightbox, setLightbox] = useState<number | null>(null);

  const fail = useCallback(
    (e: unknown, fallback: string) => {
      if (lostAccess(e)) expire();
      setError(e instanceof ApiError ? e.message : fallback);
    },
    [expire],
  );

  useEffect(() => {
    if (!id) return;
    let active = true;
    api.admin
      .order(id)
      .then((loaded) => {
        if (!active) return;
        setOrder(loaded);
        setError(undefined);
      })
      .catch((e) => active && fail(e, "Não foi possível carregar o pedido."));
    return () => {
      active = false;
    };
  }, [id, fail]);

  const reload = useCallback(async () => {
    if (!id) return;
    try {
      setOrder(await api.admin.order(id));
    } catch {
      /* o estado anterior continua à vista */
    }
  }, [id]);

  // Atualiza o item na hora e, quando o arquivo 3D muda de fase, recarrega o pedido
  // inteiro: a linha do tempo ganha as anotações internas (pedido, pronto).
  const setItemModel = useCallback(
    (itemId: string, model: ModelDto) => {
      setOrder((current) =>
        current && { ...current, items: current.items.map((i) => (i.id === itemId ? { ...i, model } : i)) },
      );
      if (model.status !== "none") void reload();
    },
    [reload],
  );

  // enquanto algum arquivo 3D está sendo gerado, pergunta o andamento a cada 3 s
  const orderId = order?.id;
  const running = order?.items
    .filter((i) => i.productType !== "quadro" && (i.model.status === "processing" || i.model.status === "queued"))
    .map((i) => i.id)
    .join(",");
  useEffect(() => {
    if (!orderId || !running) return;
    const timer = setInterval(async () => {
      for (const itemId of running.split(",")) {
        try {
          setItemModel(itemId, await api.admin.model(orderId, itemId));
        } catch {
          /* tenta de novo no próximo ciclo */
        }
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [orderId, running, setItemModel]);

  async function changeStatus(next: OrderStatus) {
    if (!order) return;
    if (next === "canceled" && !window.confirm("Cancelar este pedido? Dá para reabrir depois.")) return;
    setBusy(true);
    setError(undefined);
    try {
      setOrder(await api.admin.updateOrder(order.id, { status: next, note: note.trim() || undefined }));
      setNote("");
    } catch (e) {
      fail(e, "Não foi possível mudar o status.");
    } finally {
      setBusy(false);
    }
  }

  async function saveNotes() {
    if (!order || adminNotes === undefined) return;
    setBusy(true);
    setSaved(false);
    try {
      setOrder(await api.admin.updateOrder(order.id, { adminNotes }));
      setAdminNotes(undefined);
      setSaved(true);
    } catch (e) {
      fail(e, "Não foi possível salvar a anotação.");
    } finally {
      setBusy(false);
    }
  }

  if (!id) {
    return (
      <>
        <AdminBar />
        <main id="conteudo" className="container-page py-8">
          <Alert>Pedido não informado.</Alert>
        </main>
      </>
    );
  }

  // imagens ampliáveis: foto original e prévia de cada item
  const gallery: LightboxImage[] =
    order?.items.flatMap((item) => [
      ...(item.photoUrl ? [{ src: fileUrl(item.photoUrl)!, width: 1024, height: 1024, alt: `Foto original de ${item.petName ?? "o pet"}` }] : []),
      ...(item.imageUrl ? [{ src: fileUrl(item.imageUrl)!, width: 1024, height: 1024, alt: `Prévia: ${productLabel(item)} de ${item.petName ?? "seu pet"}` }] : []),
    ]) ?? [];
  const open = (url: string | undefined) => {
    const index = gallery.findIndex((g) => g.src === fileUrl(url));
    if (index >= 0) setLightbox(index);
  };

  return (
    <>
      <AdminBar />
      <main id="conteudo" className="container-page grid gap-8 py-8">
        <Link href="/admin" className="w-fit font-semibold text-navy underline underline-offset-4">
          ← Pedidos
        </Link>

        {error && <Alert>{error}</Alert>}
        {!order && !error && <Loading>Carregando o pedido…</Loading>}

        {order && (
          <>
            <div className="grid gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="font-display text-4xl font-extrabold">{order.code}</h1>
                <StatusBadge status={order.status} />
                <span className="text-ink-soft">Recebido em {formatDateTime(order.createdAt)}</span>
              </div>

              {ORDER_TRANSITIONS[order.status].length > 0 && (
                <div className="grid max-w-3xl gap-3 rounded-card border border-line bg-white p-4 shadow-soft">
                  <TextField
                    label="Recado para o cliente"
                    optional
                    maxLength={300}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    hint="Aparece na linha do tempo que o cliente vê (ex.: “Pix recebido”)."
                  />
                  <div className="flex flex-wrap gap-2">
                    {ORDER_TRANSITIONS[order.status].map((next) => (
                      <Button
                        key={next}
                        size="md"
                        variant={next === "canceled" ? "secondary" : "primary"}
                        disabled={busy}
                        onClick={() => void changeStatus(next)}
                      >
                        {ACTION[next]}
                        <span className="sr-only"> (muda para {ORDER_STATUS_LABEL[next]})</span>
                      </Button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="grid gap-8 lg:grid-cols-[1fr_22rem] lg:items-start">
              <ul className="grid gap-6" aria-label="Itens do pedido">
                {order.items.map((item) => (
                  <Card as="li" key={item.id} className="grid gap-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="font-display text-2xl font-extrabold">
                        {productLabel(item)} {item.petName ? `de ${item.petName}` : "do pet"}
                      </h3>
                      <p className="font-semibold">{isVoucherGift(item) ? "Grátis (voucher)" : formatCents(item.unitCents)}</p>
                    </div>
                    {item.productType === "quadro" ? (
                      <p className="text-ink-soft">{productDetails(item)}</p>
                    ) : (
                      <ProductionSheet
                        code={order.code}
                        position={(() => {
                          const sculptures = order.items.filter((i) => i.productType !== "quadro");
                          return `escultura ${sculptures.indexOf(item) + 1} de ${sculptures.length}`;
                        })()}
                        item={item}
                        notes={order.notes}
                        voucherCode={order.voucherCode}
                      />
                    )}

                    <div className="grid grid-cols-2 gap-3">
                      {[
                        { url: item.photoUrl, label: "Foto original", download: item.photoDownloadUrl },
                        { url: item.imageUrl, label: item.productType === "quadro" ? "Arte aprovada" : "Prévia aprovada", download: item.imageDownloadUrl },
                      ].map(({ url, label, download }) => (
                        <figure key={label} className="grid gap-2">
                          {url ? (
                            <button
                              type="button"
                              onClick={() => open(url)}
                              className="block w-full overflow-hidden rounded-soft bg-pearl"
                              aria-label={`Ampliar: ${label}`}
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={fileUrl(url)} alt="" className="aspect-square w-full object-contain" />
                            </button>
                          ) : (
                            <div className="grid aspect-square place-items-center rounded-soft bg-pearl text-sm text-ink-soft">
                              Sem imagem
                            </div>
                          )}
                          <figcaption className="text-center text-sm text-ink-soft">{label}</figcaption>
                          {download && (
                            <Button
                              href={fileUrl(download)}
                              size="sm"
                              variant="secondary"
                              icon={<DownloadIcon />}
                              className="w-full"
                              download
                            >
                              Baixar<span className="sr-only"> {label.toLowerCase()}</span>
                            </Button>
                          )}
                        </figure>
                      ))}
                    </div>

                    {item.productType === "quadro" ? (
                      <PortraitProductionPanel code={order.code} item={item} demo={config?.imageProvider.mode === "mock"} />
                    ) : (
                      <ModelPanel
                        orderId={order.id}
                        orderStatus={order.status}
                        item={item}
                        demo={config?.modelProvider.mode === "mock"}
                        providerName={config?.modelProvider.name}
                        onModel={setItemModel}
                      />
                    )}
                  </Card>
                ))}
              </ul>

              <div className="grid gap-6">
                <PaymentCard order={order} enabled={!!config?.payments} onOrder={setOrder} />
                <ShippingCard order={order} />

                <Card className="grid gap-3">
                  <TextAreaField
                    label="Anotações internas"
                    maxLength={2000}
                    value={adminNotes ?? order.adminNotes ?? ""}
                    onChange={(e) => {
                      setAdminNotes(e.target.value);
                      setSaved(false);
                    }}
                    hint="Só você vê."
                  />
                  <div className="flex items-center gap-3">
                    <Button size="sm" onClick={() => void saveNotes()} disabled={busy || adminNotes === undefined}>
                      Salvar anotação
                    </Button>
                    {saved && <span role="status" className="text-sm font-semibold text-navy">Salvo.</span>}
                  </div>
                </Card>

                <Card>
                  <h2 className="mb-4 font-display text-xl font-extrabold">Andamento</h2>
                  <Timeline events={order.timeline} />
                </Card>
              </div>
            </div>
          </>
        )}

        <Lightbox
          label="Imagens do pedido"
          images={gallery}
          index={lightbox}
          onIndexChange={setLightbox}
          onClose={() => setLightbox(null)}
        />
      </main>
    </>
  );
}
