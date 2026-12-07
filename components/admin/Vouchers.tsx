"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { TextField } from "@/components/ui/Field";
import { Alert, Loading, formatDateTime } from "@/components/ui/Status";
import { catalog } from "@/content/estatua";
import { images } from "@/content/images";
import { site } from "@/content/site";
import { cn } from "@/lib/cn";
import { ApiError, api } from "@/lib/loja/api";
import {
  VOUCHER_FILTERS,
  VOUCHER_FILTER_LABEL,
  VOUCHER_STATUS_LABEL,
  type AdminVoucherDto,
  type VoucherFilter,
  type VoucherStatus,
} from "@/lib/loja/tipos";
import { AdminBar, lostAccess, useAdmin } from "./AdminGate";

type Page = {
  vouchers: AdminVoucherDto[];
  total: number;
  pageSize: number;
  counts: Record<VoucherFilter, number>;
};

/** O máximo de códigos por lote (o servidor confere: MAX_BATCH). */
const MAX_BATCH = 100;

const ZONE = "America/Sao_Paulo";
const dateBr = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: ZONE });
/** "2026-12-31" no fuso de Brasília (o formato do campo de data). */
const dateInput = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format(new Date(iso));

const statusTone: Record<VoucherStatus, string> = {
  active: "bg-navy text-white",
  used_up: "bg-pearl text-ink-soft ring-1 ring-inset ring-ink-soft/30",
  expired: "bg-pink-mist text-pink-deep ring-1 ring-inset ring-pink-deep/30",
  disabled: "bg-white text-ink-soft ring-1 ring-inset ring-ink-soft/40 line-through",
};

function VoucherStatusBadge({ status }: { status: VoucherStatus }) {
  return (
    <span className={cn("inline-flex whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wide", statusTone[status])}>
      {VOUCHER_STATUS_LABEL[status]}
    </span>
  );
}

// ───────── Mandar ao cliente ─────────

/** O desconto do voucher (o mesmo para todos: `catalog.voucherDiscountPct`). */
const PCT = catalog.voucherDiscountPct;

/** O link que já leva o código: o carrinho do cliente aplica o voucher sozinho. */
const voucherLink = (code: string) => `${window.location.origin}/personalizar?voucher=${encodeURIComponent(code)}`;

/** Texto pronto para o dono mandar ao cliente (ele escolhe o contato no WhatsApp). */
function shareMessage(voucher: AdminVoucherDto): string {
  return [
    `Olá! Você ganhou um voucher da ${site.shortName}: ${PCT}% de desconto na escultura 3D do seu pet.`,
    `Para usar, abra o link, crie a escultura do seu pet e envie o pedido: o desconto já aparece no carrinho.\n${voucherLink(voucher.code)}`,
    `O código do seu voucher é ${voucher.code} (se precisar, digite no carrinho, em "Tenho um voucher").`,
    voucher.expiresAt ? `Vale até ${dateBr.format(new Date(voucher.expiresAt))}.` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

const shareUrl = (voucher: AdminVoucherDto) => `https://wa.me/?text=${encodeURIComponent(shareMessage(voucher))}`;

/** Copiar um texto (o código, ou a lista de códigos), com aviso de que deu certo. */
function CopyButton({
  text,
  children,
  size = "sm",
  variant = "secondary",
}: {
  text: string | (() => Promise<string>);
  children: React.ReactNode;
  size?: "sm" | "md";
  variant?: "secondary" | "ghost";
}) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  async function copy() {
    try {
      if (typeof text === "string") await navigator.clipboard.writeText(text);
      else if (typeof ClipboardItem !== "undefined" && navigator.clipboard.write) {
        // Safari (iPhone e Mac) só deixa copiar dentro do toque: entrega a promessa da lista já
        const blob = text().then((value) => new Blob([value], { type: "text/plain" }));
        await navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]);
      } else await navigator.clipboard.writeText(await text());
      setState("done");
    } catch {
      setState("failed");
    }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), 2500);
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button variant={variant} size={size} onClick={() => void copy()}>
        {children}
      </Button>
      <span role="status" className="text-sm font-semibold text-navy">
        {state === "done" ? "Copiado!" : state === "failed" ? "Não deu: selecione e copie à mão." : ""}
      </span>
    </span>
  );
}

// ───────── Planilha e cartões ─────────

/** Planilha para o Excel (separador ";" e acentos certos). */
function downloadCsv(vouchers: AdminVoucherDto[], name: string) {
  const cell = (value: string) => (/[";\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);
  const rows = [
    ["Código", "Motivo ou lote", "Entregue para", "Entregue em", "Válido até", "Status", "Usos", "Link para o cliente"],
    ...vouchers.map((v) => [
      v.code,
      v.label ?? "",
      v.deliveredTo ?? "",
      v.deliveredAt ? dateBr.format(new Date(v.deliveredAt)) : "",
      v.expiresAt ? dateBr.format(new Date(v.expiresAt)) : "não vence",
      VOUCHER_STATUS_LABEL[v.status],
      `${v.uses} de ${v.maxUses}`,
      voucherLink(v.code),
    ]),
  ];
  const csv = "﻿" + rows.map((row) => row.map(cell).join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `vouchers-${name}-${dateInput(new Date().toISOString())}.csv`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Um cartão-presente para imprimir e entregar junto com o pedido (ou na loja). */
function VoucherCard({ voucher, host }: { voucher: AdminVoucherDto; host: string }) {
  return (
    <article className="cartao-voucher">
      <div className="flex items-center gap-[3mm]">
        {/* eslint-disable-next-line @next/next/no-img-element -- impressão: a imagem precisa estar pronta antes do diálogo */}
        <img src={images.emblem.src} alt="" width={images.emblem.width} height={images.emblem.height} className="h-[11mm] w-auto" />
        <div>
          <p className="text-[7pt] font-extrabold uppercase tracking-[0.2em] text-pink-deep">Vale-desconto</p>
          <p className="font-display text-[11pt] font-extrabold leading-tight">{site.name}</p>
        </div>
      </div>
      <p className="font-display text-[10.5pt] font-extrabold leading-tight">{PCT}% de desconto na escultura 3D do seu pet</p>
      <p className="text-center font-display text-[16pt] font-extrabold leading-none tracking-wider text-navy">{voucher.code}</p>
      <ol className="grid list-decimal gap-[0.4mm] pl-[4mm] text-[7.5pt] leading-snug">
        <li>
          Entre em <strong>{host}/personalizar</strong> e crie a escultura do seu pet.
        </li>
        <li>No carrinho, toque em &quot;Tenho um voucher&quot; e digite o código.</li>
      </ol>
      <p className="mt-auto text-[7pt] text-ink-soft">
        {voucher.expiresAt ? `Válido até ${dateBr.format(new Date(voucher.expiresAt))}` : "Sem data para vencer"} ·{" "}
        {voucher.maxUses > 1 ? "um por pessoa" : "uso único"}
        {voucher.deliveredTo ? ` · para ${voucher.deliveredTo}` : ""}
      </p>
    </article>
  );
}

/**
 * Folha de cartões (8 por página A4). Vai direto no <body> e só aparece na
 * impressão; enquanto ela existe, o resto da página some do papel.
 */
function PrintSheet({ vouchers, onDone }: { vouchers: AdminVoucherDto[]; onDone: () => void }) {
  const sheet = useRef<HTMLDivElement>(null);
  // imprime uma vez por folha (o onDone muda a cada renderização do pai)
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  });
  useEffect(() => {
    let finished = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const done = () => {
      if (finished) return;
      finished = true;
      document.body.classList.remove("imprimindo-vouchers");
      doneRef.current();
    };
    // No celular, print() volta na hora e o papel é montado (e remontado, ao mudar uma opção)
    // com a página aberta: a folha, invisível na tela, fica mais um pouco. No computador sai já.
    const wait = window.matchMedia("(pointer: coarse)").matches ? 2 * 60 * 1000 : 0;
    const afterPrint = () => {
      clearTimeout(timer);
      timer = setTimeout(done, wait);
    };
    document.body.classList.add("imprimindo-vouchers");
    window.addEventListener("afterprint", afterPrint);
    // espera a imagem do logo carregar, senão o papel sai sem ela
    const imgs = [...(sheet.current?.querySelectorAll("img") ?? [])];
    void Promise.all(imgs.map((img) => img.decode().catch(() => undefined))).then(() => {
      if (finished) return;
      window.print();
    });
    return () => {
      finished = true;
      clearTimeout(timer);
      window.removeEventListener("afterprint", afterPrint);
      document.body.classList.remove("imprimindo-vouchers");
    };
  }, [vouchers]);
  const host = window.location.host;
  return createPortal(
    <div ref={sheet} className="folha-vouchers" aria-hidden="true">
      {vouchers.map((v) => (
        <VoucherCard key={v.id} voucher={v} host={host} />
      ))}
    </div>,
    document.body,
  );
}

/** Copiar, imprimir e baixar uma lista inteira (um lote, uma aba, uma busca). */
function ListActions({
  load,
  name,
  onPrint,
  count,
}: {
  load: () => Promise<AdminVoucherDto[]>;
  name: string;
  onPrint: (vouchers: AdminVoucherDto[]) => void;
  count: number;
}) {
  const { expire } = useAdmin();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  async function run(action: (vouchers: AdminVoucherDto[]) => void) {
    setBusy(true);
    setError(undefined);
    try {
      action(await load());
    } catch (e) {
      if (lostAccess(e)) expire();
      setError(e instanceof ApiError ? e.message : "Não foi possível carregar a lista. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <CopyButton text={async () => (await load()).map((v) => v.code).join("\n")}>
          Copiar os códigos{count > 1 ? ` (${count})` : ""}
        </CopyButton>
        <Button
          variant="secondary"
          size="sm"
          disabled={busy}
          onClick={() =>
            void run((list) => {
              // cartão de código usado, vencido ou desativado seria um presente que não funciona
              const usable = list.filter((v) => v.status === "active");
              if (usable.length) onPrint(usable);
              else setError("Nenhum código desta lista ainda vale: não há cartão para imprimir.");
            })
          }
        >
          Imprimir cartões
        </Button>
        <Button variant="secondary" size="sm" disabled={busy} onClick={() => void run((list) => downloadCsv(list, name))}>
          Baixar planilha
        </Button>
      </div>
      {error && <Alert>{error}</Alert>}
    </div>
  );
}

// ───────── Criar ─────────

const slug = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "lote";

function NewVouchers({
  onCreated,
  onShowBatch,
  onPrint,
}: {
  onCreated: () => void;
  onShowBatch: (label: string) => void;
  onPrint: (vouchers: AdminVoucherDto[]) => void;
}) {
  const { expire } = useAdmin();
  const [mode, setMode] = useState<"batch" | "single">("batch");
  const [label, setLabel] = useState("");
  const [code, setCode] = useState("");
  const [count, setCount] = useState("10");
  const [maxUses, setMaxUses] = useState("1");
  const [expiresOn, setExpiresOn] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [created, setCreated] = useState<{ kind: "batch"; vouchers: AdminVoucherDto[] } | { kind: "single"; voucher: AdminVoucherDto }>();

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      if (mode === "batch") {
        const { vouchers } = await api.admin.createVoucherBatch({
          count: Number(count),
          label: label.trim() || undefined,
          expiresOn: expiresOn || undefined,
        });
        setCreated({ kind: "batch", vouchers });
      } else {
        const voucher = await api.admin.createVoucher({
          code: code.trim() || undefined,
          label: label.trim() || undefined,
          maxUses: Number(maxUses),
          expiresOn: expiresOn || undefined,
        });
        setCreated({ kind: "single", voucher });
        setCode("");
        setMaxUses("1");
      }
      onCreated();
    } catch (e) {
      if (lostAccess(e)) expire();
      setError(e instanceof ApiError ? e.message : "Não foi possível criar os vouchers.");
    } finally {
      setBusy(false);
    }
  }

  const tab = (value: "batch" | "single", text: string) => (
    <button
      type="button"
      aria-pressed={mode === value}
      onClick={() => {
        setMode(value);
        setError(undefined);
      }}
      className={cn(
        "min-h-11 rounded-full px-5 text-sm font-semibold transition-colors",
        mode === value ? "bg-navy text-white" : "text-ink hover:bg-pearl",
      )}
    >
      {text}
    </button>
  );

  return (
    <Card className="grid gap-5">
      <div className="grid gap-3">
        <h2 id="novo-voucher" className="font-display text-xl font-extrabold">
          Criar voucher
        </h2>
        <div role="group" aria-label="Como criar" className="flex w-fit flex-wrap gap-1 rounded-3xl border border-line bg-white p-1">
          {tab("batch", "Vários códigos (um para cada cliente)")}
          {tab("single", "Um código só")}
        </div>
      </div>

      <form onSubmit={submit} className="grid gap-4" aria-labelledby="novo-voucher">
        {mode === "batch" ? (
          <p className="text-sm text-ink-soft">
            Gera de uma vez os códigos para você entregar: cada um vale para uma pessoa ({PCT}% de desconto nas
            esculturas). Depois é só copiar, imprimir os cartões ou mandar no WhatsApp.
          </p>
        ) : (
          <p className="text-sm text-ink-soft">
            Um código com o nome que você quiser, fácil de lembrar, que pode valer para várias pessoas (ex.: CRISTAL-NATAL,
            para escrever no cartão da lembrancinha, num sorteio ou numa ação no Instagram). Cada conta usa uma vez.
          </p>
        )}
        <div className="grid gap-4 md:grid-cols-2">
          {mode === "batch" && (
            <TextField
              label="Quantos códigos"
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_BATCH}
              required
              value={count}
              onChange={(e) => setCount(e.target.value)}
              hint={`De 1 a ${MAX_BATCH} por vez.`}
            />
          )}
          <TextField
            label={mode === "batch" ? "Motivo ou nome do lote" : "Para quem ou por quê"}
            optional
            maxLength={120}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            hint={mode === "batch" ? "Só você vê. Ex.: Natal 2026. Serve para achar o lote depois." : "Só você vê. Ex.: sorteio do Instagram."}
          />
          {mode === "single" && (
            <>
              <TextField
                label="Código"
                optional
                maxLength={24}
                autoComplete="off"
                spellCheck={false}
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                hint="Letras, números e hífen, de 4 a 24 (ex.: CRISTAL-NATAL). Em branco, o sistema gera um código difícil de adivinhar (AUMOR-XXXXXXXX)."
                className="uppercase"
              />
              <TextField
                label="Quantas pessoas podem usar"
                type="number"
                inputMode="numeric"
                min={1}
                max={1000}
                required
                value={maxUses}
                onChange={(e) => setMaxUses(e.target.value)}
                hint="Cada conta usa uma vez. 1 = para uma pessoa só."
              />
            </>
          )}
          <TextField
            label="Válido até"
            type="date"
            optional
            value={expiresOn}
            onChange={(e) => setExpiresOn(e.target.value)}
            hint="Vale até as 23:59 desse dia. Em branco, não vence."
          />
        </div>
        {error && <Alert>{error}</Alert>}
        <div>
          <Button type="submit" disabled={busy}>
            {busy
              ? "Criando…"
              : mode === "batch"
                ? `Gerar ${Number(count) > 1 ? `${Number(count)} códigos` : "o código"}`
                : "Criar voucher"}
          </Button>
        </div>
      </form>

      {created?.kind === "single" && (
        <div role="status" className="grid gap-3 rounded-soft border-2 border-gold bg-gold-mist p-4">
          <p className="font-semibold">
            Voucher criado: {PCT}% de desconto nas esculturas
            {created.voucher.maxUses > 1 ? `, para até ${created.voucher.maxUses} pessoas` : ""}.
          </p>
          <p className="break-all font-display text-3xl font-extrabold tracking-wide text-navy">{created.voucher.code}</p>
          <div className="flex flex-wrap items-center gap-2">
            <CopyButton text={created.voucher.code} size="md">
              Copiar código<span className="sr-only"> {created.voucher.code}</span>
            </CopyButton>
            <Button href={shareUrl(created.voucher)} size="md">
              Mandar no WhatsApp
            </Button>
          </div>
        </div>
      )}

      {created?.kind === "batch" && created.vouchers.length > 0 && (
        <div role="status" className="grid gap-3 rounded-soft border-2 border-gold bg-gold-mist p-4">
          <p className="font-semibold">
            {created.vouchers.length === 1 ? "1 código criado" : `${created.vouchers.length} códigos criados`} no lote{" "}
            &quot;{created.vouchers[0].label}&quot;: cada um vale {PCT}% de desconto nas esculturas, para uma pessoa.
          </p>
          <ul className="grid max-h-48 gap-x-6 overflow-auto font-display font-extrabold tracking-wide text-navy sm:grid-cols-2 lg:grid-cols-3">
            {created.vouchers.map((v) => (
              <li key={v.id}>{v.code}</li>
            ))}
          </ul>
          <ListActions
            load={async () => created.vouchers}
            name={slug(created.vouchers[0].label ?? "lote")}
            onPrint={onPrint}
            count={created.vouchers.length}
          />
          <p className="flex flex-wrap items-center gap-x-2 text-sm">
            <Button variant="ghost" size="sm" className="px-0!" onClick={() => onShowBatch(created.vouchers[0].label ?? "")}>
              Ver o lote na lista
            </Button>
            <span className="text-ink-soft">e marcar para quem entregou cada código.</span>
          </p>
        </div>
      )}
    </Card>
  );
}

// ───────── Lista ─────────

function VoucherRow({ voucher, onChange }: { voucher: AdminVoucherDto; onChange: (next: AdminVoucherDto) => void }) {
  const { expire } = useAdmin();
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [delivering, setDelivering] = useState(false);
  const [deliveredTo, setDeliveredTo] = useState(voucher.deliveredTo ?? "");
  const [maxUses, setMaxUses] = useState(String(voucher.maxUses));
  const [expiresOn, setExpiresOn] = useState(voucher.expiresAt ? dateInput(voucher.expiresAt) : "");
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (delivering) nameRef.current?.focus();
  }, [delivering]);

  async function save(patch: Parameters<typeof api.admin.updateVoucher>[1], done: string) {
    setBusy(true);
    setMessage(undefined);
    try {
      const next = await api.admin.updateVoucher(voucher.id, patch);
      onChange(next);
      setMaxUses(String(next.maxUses));
      setExpiresOn(next.expiresAt ? dateInput(next.expiresAt) : "");
      setDeliveredTo(next.deliveredTo ?? "");
      setEditing(false);
      setDelivering(false);
      setMessage({ ok: true, text: done });
    } catch (e) {
      if (lostAccess(e)) expire();
      setMessage({ ok: false, text: e instanceof ApiError ? e.message : "Não foi possível salvar." });
    } finally {
      setBusy(false);
    }
  }

  const usable = voucher.status === "active";
  const shown = voucher.redemptions.slice(0, 3);
  return (
    <tr>
      <th scope="row" className="font-normal">
        <span className="cell-label">Código</span>
        <span>
          <span className="block whitespace-nowrap font-display text-base font-extrabold tracking-wide">{voucher.code}</span>
          {voucher.label && <span className="block text-sm text-ink-soft">{voucher.label}</span>}
          <span className="block text-xs text-ink-soft">Criado em {formatDateTime(voucher.createdAt)}</span>
        </span>
      </th>
      <td>
        <span className="cell-label">Entrega</span>
        {voucher.deliveredAt ? (
          <span className="grid gap-0.5 text-sm">
            <span className="font-semibold">
              Entregue{voucher.deliveredTo ? ` para ${voucher.deliveredTo}` : ""}
            </span>
            <span className="text-xs text-ink-soft">em {dateBr.format(new Date(voucher.deliveredAt))}</span>
          </span>
        ) : (
          <span className="text-sm text-ink-soft">{usable ? "Ainda não entregue" : "—"}</span>
        )}
      </td>
      <td>
        <span className="cell-label">Usos</span>
        <span className="whitespace-nowrap font-semibold">
          {voucher.uses} de {voucher.maxUses}
        </span>
      </td>
      <td>
        <span className="cell-label">Validade</span>
        <span className="whitespace-nowrap">{voucher.expiresAt ? dateBr.format(new Date(voucher.expiresAt)) : "Não vence"}</span>
      </td>
      <td>
        <span className="cell-label">Status</span>
        <VoucherStatusBadge status={voucher.status} />
      </td>
      <td>
        <span className="cell-label">Pedidos</span>
        {voucher.redemptions.length === 0 ? (
          <span className="text-sm text-ink-soft">Nenhum ainda</span>
        ) : (
          <span className="grid gap-0.5">
            {shown.map((r) => (
              <span key={r.orderId} className="text-sm">
                <Link href={`/admin/pedido?id=${r.orderId}`} className="font-semibold text-pink-deep underline underline-offset-4">
                  {r.orderCode}
                </Link>
                {r.accountEmail && <span className="block break-all text-xs text-ink-soft">{r.accountEmail}</span>}
              </span>
            ))}
            {voucher.redemptions.length > shown.length && (
              <span className="text-xs text-ink-soft">e mais {voucher.redemptions.length - shown.length}</span>
            )}
          </span>
        )}
      </td>
      <td>
        <span className="cell-label">Ações</span>
        <span className="grid justify-items-start gap-2">
          <span className="flex flex-wrap gap-2">
            <CopyButton text={voucher.code}>
              Copiar código<span className="sr-only"> {voucher.code}</span>
            </CopyButton>
            {usable && (
              // mandou no WhatsApp: já abre o "entregue para quem"
              <Button href={shareUrl(voucher)} size="sm" variant="ghost" onClick={() => !voucher.deliveredAt && setDelivering(true)}>
                WhatsApp<span className="sr-only"> (mandar o voucher {voucher.code})</span>
              </Button>
            )}
          </span>
          <span className="flex flex-wrap gap-2">
            {usable && !voucher.deliveredAt && (
              <Button size="sm" variant="secondary" aria-expanded={delivering} onClick={() => setDelivering(!delivering)}>
                Marcar como entregue<span className="sr-only"> o voucher {voucher.code}</span>
              </Button>
            )}
            {voucher.deliveredAt && voucher.uses === 0 && (
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => void save({ delivered: false }, "Voltou para \"Para entregar\".")}>
                Desfazer entrega<span className="sr-only"> do voucher {voucher.code}</span>
              </Button>
            )}
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => void save({ active: !voucher.active }, voucher.active ? "Desativado." : "Reativado.")}
            >
              {voucher.active ? "Desativar" : "Reativar"}
              <span className="sr-only"> o voucher {voucher.code}</span>
            </Button>
            <Button size="sm" variant="ghost" aria-expanded={editing} onClick={() => setEditing(!editing)}>
              Editar<span className="sr-only"> usos e validade de {voucher.code}</span>
            </Button>
          </span>
          {delivering && (
            <form
              className="grid gap-2 rounded-soft bg-gold-mist p-3"
              onSubmit={(e) => {
                e.preventDefault();
                void save({ delivered: true, deliveredTo: deliveredTo.trim() || null }, "Marcado como entregue.");
              }}
            >
              <label className="grid gap-1 text-sm font-semibold">
                Para quem (opcional)
                <input
                  ref={nameRef}
                  value={deliveredTo}
                  maxLength={120}
                  onChange={(e) => setDeliveredTo(e.target.value)}
                  placeholder="Ex.: Maria, tutora do Thor"
                  className="min-h-11 rounded-soft border border-field bg-white px-3 text-base font-normal"
                />
              </label>
              <span className="flex flex-wrap gap-2">
                <Button type="submit" size="sm" disabled={busy}>
                  Salvar como entregue
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setDelivering(false)}>
                  Cancelar
                </Button>
              </span>
            </form>
          )}
          {editing && (
            <span className="grid gap-2 rounded-soft bg-pearl p-3">
              <label className="grid gap-1 text-sm font-semibold">
                Pessoas que podem usar
                <input
                  type="number"
                  min={Math.max(1, voucher.uses)}
                  max={1000}
                  value={maxUses}
                  onChange={(e) => setMaxUses(e.target.value)}
                  className="min-h-11 w-28 rounded-soft border border-field bg-white px-3 text-base font-normal"
                />
              </label>
              <label className="grid gap-1 text-sm font-semibold">
                Válido até (em branco: não vence)
                <input
                  type="date"
                  value={expiresOn}
                  onChange={(e) => setExpiresOn(e.target.value)}
                  className="min-h-11 rounded-soft border border-field bg-white px-3 text-base font-normal"
                />
              </label>
              <span>
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() => void save({ maxUses: Number(maxUses), expiresOn: expiresOn || null }, "Salvo.")}
                >
                  Salvar
                </Button>
              </span>
            </span>
          )}
          {message && (
            <span role="status" className={message.ok ? "text-sm font-semibold text-navy" : "text-sm font-semibold text-danger"}>
              {message.text}
            </span>
          )}
        </span>
      </td>
    </tr>
  );
}

const EMPTY_TEXT: Record<VoucherFilter, string> = {
  to_deliver: "Nenhum código esperando para ser entregue. Gere um lote acima.",
  delivered: "Nenhum código entregue esperando o cliente usar.",
  used: "Nenhum voucher foi usado ainda.",
  inactive: "Nenhum voucher vencido ou desativado.",
  all: "Você ainda não criou nenhum voucher.",
};

/**
 * Vouchers de presente: gerar em lote (ou um só), entregar (WhatsApp, cartão
 * impresso ou a lista de códigos), marcar quem recebeu e acompanhar os usos.
 */
export function Vouchers() {
  const { expire } = useAdmin();
  const params = useSearchParams();
  const initial = params.get("q") ?? "";
  const [query, setQuery] = useState(initial);
  const [search, setSearch] = useState(initial);
  const [filter, setFilter] = useState<VoucherFilter>("to_deliver");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Page>();
  const [error, setError] = useState<string>();
  const [refresh, setRefresh] = useState(0);
  const [printing, setPrinting] = useState<AdminVoucherDto[]>();
  const listRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(query);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    let active = true;
    api.admin
      .vouchers({ q: search, status: filter, page })
      .then((result) => {
        if (!active) return;
        setData(result);
        setError(undefined);
      })
      .catch((e) => {
        if (!active) return;
        if (lostAccess(e)) expire();
        setError(e instanceof ApiError ? e.message : "Não foi possível carregar os vouchers.");
      });
    return () => {
      active = false;
    };
  }, [search, filter, page, refresh, expire]);

  /** Depois de mudar um voucher na lista: só os números das abas (a lista fica como está). */
  async function refreshCounts() {
    try {
      const { counts } = await api.admin.vouchers({ q: search, status: filter, page });
      setData((current) => (current ? { ...current, counts } : current));
    } catch {
      /* os números se acertam na próxima busca */
    }
  }

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const listName = slug(`${VOUCHER_FILTER_LABEL[filter]}${search ? ` ${search}` : ""}`);
  const loadAll = async () => (await api.admin.exportVouchers({ q: search, status: filter })).vouchers;

  return (
    <>
      <AdminBar />
      <main id="conteudo" className="container-page grid gap-6 py-8">
        <div>
          <h1 className="font-display text-3xl font-extrabold">Vouchers</h1>
          <p className="mt-1 max-w-3xl text-ink-soft">
            Descontos para os seus clientes: cada voucher vale {PCT}% de desconto nas esculturas do pedido (somado ao
            desconto da 2ª escultura). Gere os códigos, entregue (WhatsApp, cartão impresso junto com a lembrancinha ou a
            lista) e marque para quem foi. O frete não tem desconto.
          </p>
        </div>

        <NewVouchers
          onCreated={() => setRefresh((n) => n + 1)}
          onPrint={setPrinting}
          onShowBatch={(label) => {
            setQuery(label);
            setSearch(label);
            setFilter("to_deliver");
            setPage(1);
            listRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
          }}
        />

        <section ref={listRef} aria-labelledby="lista-vouchers" className="grid scroll-mt-24 gap-4">
          <h2 id="lista-vouchers" className="font-display text-xl font-extrabold">
            Seus vouchers
          </h2>
          <div role="group" aria-label="Mostrar" className="flex flex-wrap gap-2">
            {VOUCHER_FILTERS.map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={filter === f}
                onClick={() => {
                  setFilter(f);
                  setPage(1);
                }}
                className={cn(
                  "min-h-11 rounded-full border px-4 text-sm font-semibold transition-colors",
                  filter === f ? "border-navy bg-navy text-white" : "border-line bg-white text-ink hover:border-navy",
                )}
              >
                {VOUCHER_FILTER_LABEL[f]}
                {data ? ` (${data.counts[f]})` : ""}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="w-full max-w-sm">
              <TextField
                label="Buscar por código, lote ou para quem"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                autoComplete="off"
              />
            </div>
            {data && data.total > 0 && (
              <ListActions load={loadAll} name={listName} onPrint={setPrinting} count={data.total} />
            )}
          </div>

          {error && <Alert>{error}</Alert>}
          {!data && !error && <Loading>Carregando os vouchers…</Loading>}
          {data && data.vouchers.length === 0 && (
            <p className="rounded-card border border-dashed border-field bg-white p-8 text-center text-ink-soft">
              {search ? "Nenhum voucher com essa busca nesta lista." : EMPTY_TEXT[filter]}
            </p>
          )}
          {data && data.vouchers.length > 0 && (
            <div className="table-wrapper rounded-card border border-line bg-white shadow-soft">
              <table className="orders-table">
                <caption className="sr-only">
                  Vouchers ({VOUCHER_FILTER_LABEL[filter]}), do mais novo para o mais antigo
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Código</th>
                    <th scope="col">Entrega</th>
                    <th scope="col">Usos</th>
                    <th scope="col">Validade</th>
                    <th scope="col">Status</th>
                    <th scope="col">Pedidos</th>
                    <th scope="col">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {data.vouchers.map((voucher) => (
                    <VoucherRow
                      key={voucher.id}
                      voucher={voucher}
                      onChange={(next) => {
                        // a linha fica na tela (com o aviso); os números das abas são buscados de novo
                        setData((current) =>
                          current
                            ? { ...current, vouchers: current.vouchers.map((v) => (v.id === next.id ? next : v)) }
                            : current,
                        );
                        void refreshCounts();
                      }}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {data && pages > 1 && (
            <div className="flex items-center justify-between gap-3">
              <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                Anterior
              </Button>
              <span className="text-sm text-ink-soft">
                Página {page} de {pages} ({data.total} vouchers)
              </span>
              <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>
                Próxima
              </Button>
            </div>
          )}
        </section>
      </main>
      {printing && <PrintSheet vouchers={printing} onDone={() => setPrinting(undefined)} />}
    </>
  );
}
