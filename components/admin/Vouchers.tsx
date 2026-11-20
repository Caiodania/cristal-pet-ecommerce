"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { TextField } from "@/components/ui/Field";
import { Alert, Loading, formatDateTime } from "@/components/ui/Status";
import { site } from "@/content/site";
import { cn } from "@/lib/cn";
import { ApiError, api } from "@/lib/loja/api";
import { VOUCHER_STATUS_LABEL, type AdminVoucherDto, type VoucherStatus } from "@/lib/loja/tipos";
import { AdminBar, lostAccess, useAdmin } from "./AdminGate";

type Page = { vouchers: AdminVoucherDto[]; total: number; pageSize: number };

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

/** Texto pronto para o dono mandar ao cliente (ele escolhe o contato no WhatsApp). */
function shareMessage(voucher: AdminVoucherDto): string {
  return [
    `Olá! Você ganhou um voucher da ${site.shortName}: uma escultura 3D de 10 cm do seu pet, de presente.`,
    `Para usar, crie a escultura do seu pet em ${window.location.origin}/personalizar (pode escolher qualquer tamanho) e, no carrinho, toque em "Tenho um voucher" e digite o código ${voucher.code}. A escultura sai em 10 cm, de graça.`,
    voucher.expiresAt ? `Vale até ${dateBr.format(new Date(voucher.expiresAt))}.` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

const shareUrl = (voucher: AdminVoucherDto) => `https://wa.me/?text=${encodeURIComponent(shareMessage(voucher))}`;

/** Copiar o código, com aviso de que deu certo (ou de que precisa copiar à mão). */
function CopyCode({ code, size = "sm" }: { code: string; size?: "sm" | "md" }) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setState("done");
    } catch {
      setState("failed");
    }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), 2500);
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button variant="secondary" size={size} onClick={() => void copy()}>
        Copiar código<span className="sr-only"> {code}</span>
      </Button>
      <span role="status" className="text-sm font-semibold text-navy">
        {state === "done" ? "Copiado!" : state === "failed" ? "Não deu: selecione e copie à mão." : ""}
      </span>
    </span>
  );
}

// ───────── Criar ─────────

function NewVoucher({ onCreated }: { onCreated: (voucher: AdminVoucherDto) => void }) {
  const { expire } = useAdmin();
  const [label, setLabel] = useState("");
  const [code, setCode] = useState("");
  const [maxUses, setMaxUses] = useState("1");
  const [expiresOn, setExpiresOn] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [created, setCreated] = useState<AdminVoucherDto>();

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      const voucher = await api.admin.createVoucher({
        code: code.trim() || undefined,
        label: label.trim() || undefined,
        maxUses: Number(maxUses),
        expiresOn: expiresOn || undefined,
      });
      setCreated(voucher);
      onCreated(voucher);
      setLabel("");
      setCode("");
      setMaxUses("1");
      setExpiresOn("");
    } catch (e) {
      if (lostAccess(e)) expire();
      setError(e instanceof ApiError ? e.message : "Não foi possível criar o voucher.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="grid gap-5">
      <h2 id="novo-voucher" className="font-display text-xl font-extrabold">
        Criar voucher
      </h2>
      <form onSubmit={submit} className="grid gap-4" aria-labelledby="novo-voucher">
        <div className="grid gap-4 md:grid-cols-2">
          <TextField
            label="Para quem ou por quê"
            optional
            maxLength={120}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            hint="Só você vê. Ex.: sorteio do Instagram, Maria (cliente fiel)."
          />
          <TextField
            label="Código"
            optional
            maxLength={24}
            autoComplete="off"
            spellCheck={false}
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            hint="Em branco, o sistema gera um código difícil de adivinhar (AUMOR-XXXXXXXX)."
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
            hint="Cada conta usa uma vez. 1 = presente para uma pessoa só."
          />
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
            {busy ? "Criando…" : "Criar voucher"}
          </Button>
        </div>
      </form>

      {created && (
        <div role="status" className="grid gap-3 rounded-soft border-2 border-gold bg-gold-mist p-4">
          <p className="font-semibold">
            Voucher criado: 1 escultura de 10 cm de presente
            {created.maxUses > 1 ? `, para até ${created.maxUses} pessoas` : ""}.
          </p>
          <p className="break-all font-display text-3xl font-extrabold tracking-wide text-navy">{created.code}</p>
          <div className="flex flex-wrap items-center gap-2">
            <CopyCode code={created.code} size="md" />
            <Button href={shareUrl(created)} size="md">
              Mandar no WhatsApp
            </Button>
          </div>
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
  const [maxUses, setMaxUses] = useState(String(voucher.maxUses));
  const [expiresOn, setExpiresOn] = useState(voucher.expiresAt ? dateInput(voucher.expiresAt) : "");
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();

  async function save(patch: Parameters<typeof api.admin.updateVoucher>[1], done: string) {
    setBusy(true);
    setMessage(undefined);
    try {
      const next = await api.admin.updateVoucher(voucher.id, patch);
      onChange(next);
      setMaxUses(String(next.maxUses));
      setExpiresOn(next.expiresAt ? dateInput(next.expiresAt) : "");
      setEditing(false);
      setMessage({ ok: true, text: done });
    } catch (e) {
      if (lostAccess(e)) expire();
      setMessage({ ok: false, text: e instanceof ApiError ? e.message : "Não foi possível salvar." });
    } finally {
      setBusy(false);
    }
  }

  const shown = voucher.redemptions.slice(0, 3);
  return (
    <tr>
      <th scope="row" className="font-normal">
        <span className="cell-label">Código</span>
        <span>
          <span className="block break-all font-display text-lg font-extrabold">{voucher.code}</span>
          {voucher.label && <span className="block text-sm text-ink-soft">{voucher.label}</span>}
          <span className="block text-xs text-ink-soft">Criado em {formatDateTime(voucher.createdAt)}</span>
        </span>
      </th>
      <td>
        <span className="cell-label">Usos</span>
        <span className="font-semibold">
          {voucher.uses} de {voucher.maxUses}
        </span>
      </td>
      <td>
        <span className="cell-label">Validade</span>
        <span>{voucher.expiresAt ? dateBr.format(new Date(voucher.expiresAt)) : "Não vence"}</span>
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
            <CopyCode code={voucher.code} />
            {voucher.status === "active" && (
              <Button href={shareUrl(voucher)} size="sm" variant="ghost">
                WhatsApp<span className="sr-only"> (mandar o voucher {voucher.code})</span>
              </Button>
            )}
          </span>
          <span className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() =>
                void save({ active: !voucher.active }, voucher.active ? "Desativado." : "Reativado.")
              }
            >
              {voucher.active ? "Desativar" : "Reativar"}
              <span className="sr-only"> o voucher {voucher.code}</span>
            </Button>
            <Button size="sm" variant="ghost" aria-expanded={editing} onClick={() => setEditing(!editing)}>
              Editar<span className="sr-only"> usos e validade de {voucher.code}</span>
            </Button>
          </span>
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

/** Vouchers de presente: criar, mandar ao cliente, acompanhar os usos e desativar. */
export function Vouchers() {
  const { expire } = useAdmin();
  const initial = useSearchParams().get("q") ?? "";
  const [query, setQuery] = useState(initial);
  const [search, setSearch] = useState(initial);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Page>();
  const [error, setError] = useState<string>();
  const [refresh, setRefresh] = useState(0);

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
      .vouchers({ q: search, page })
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
  }, [search, page, refresh, expire]);

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <>
      <AdminBar />
      <main id="conteudo" className="container-page grid gap-6 py-8">
        <div>
          <h1 className="font-display text-3xl font-extrabold">Vouchers</h1>
          <p className="mt-1 max-w-3xl text-ink-soft">
            Presentes para os seus clientes: cada voucher vale uma escultura de 10 cm, de graça (tamanho que não é vendido
            na loja). No carrinho, o cliente escolhe qual das esculturas dele sai em 10 cm. Cada conta usa o mesmo voucher
            uma vez; o frete continua combinado no WhatsApp.
          </p>
        </div>

        <NewVoucher onCreated={() => setRefresh((n) => n + 1)} />

        <section aria-labelledby="lista-vouchers" className="grid gap-4">
          <h2 id="lista-vouchers" className="font-display text-xl font-extrabold">
            Seus vouchers
          </h2>
          <div className="max-w-sm">
            <TextField
              label="Buscar por código ou para quem"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoComplete="off"
            />
          </div>

          {error && <Alert>{error}</Alert>}
          {!data && !error && <Loading>Carregando os vouchers…</Loading>}
          {data && data.vouchers.length === 0 && (
            <p className="rounded-card border border-dashed border-field bg-white p-8 text-center text-ink-soft">
              {search ? "Nenhum voucher com essa busca." : "Você ainda não criou nenhum voucher."}
            </p>
          )}
          {data && data.vouchers.length > 0 && (
            <div className="table-wrapper rounded-card border border-line bg-white shadow-soft">
              <table className="orders-table">
                <caption className="sr-only">Vouchers, do mais novo para o mais antigo</caption>
                <thead>
                  <tr>
                    <th scope="col">Código</th>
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
                      onChange={(next) =>
                        setData((current) =>
                          current
                            ? { ...current, vouchers: current.vouchers.map((v) => (v.id === next.id ? next : v)) }
                            : current,
                        )
                      }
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
    </>
  );
}
