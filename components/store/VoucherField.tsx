"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { ApiError, api } from "@/lib/loja/api";
import { normalizeVoucherCode, type VoucherCheckDto } from "@/lib/loja/tipos";

/**
 * "Tenho um voucher" no carrinho. Confere o código no servidor (que diz se vale,
 * se venceu, se já foi usado). O voucher dá um desconto (`pct`) nas esculturas do
 * carrinho; o frete não tem desconto.
 * O pedido confere tudo de novo: isto só serve para mostrar o total certo.
 * Fica dentro do formulário do pedido: Enter aplica o código, não envia o pedido.
 */
export function VoucherField({
  applied,
  onApply,
  onRemove,
  hasSculpture,
}: {
  applied?: VoucherCheckDto;
  onApply: (voucher: VoucherCheckDto) => void;
  onRemove: () => void;
  /** O carrinho tem alguma escultura (o desconto do voucher vale só para elas). */
  hasSculpture: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  if (applied) {
    return (
      <div className="grid gap-2 rounded-soft border-2 border-gold bg-gold-mist p-3">
        <div role="status" className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm">
            <span className="font-bold">Voucher {applied.code}</span> aplicado: {applied.pct}% de desconto nas esculturas.
          </p>
          <Button variant="ghost" size="sm" onClick={onRemove}>
            Remover<span className="sr-only"> o voucher</span>
          </Button>
        </div>
        {!hasSculpture && (
          <p className="text-sm font-semibold text-danger">
            O desconto do voucher vale para as esculturas: crie uma escultura e adicione ao carrinho.
          </p>
        )}
      </div>
    );
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-11 items-center justify-self-start font-semibold text-pink-deep underline underline-offset-4"
      >
        Tenho um voucher
      </button>
    );
  }

  async function apply() {
    const typed = normalizeVoucherCode(code);
    if (!typed) return setError("Digite o código do voucher.");
    setBusy(true);
    setError(undefined);
    try {
      onApply(await api.checkVoucher(typed));
      setCode("");
      setOpen(false);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Não foi possível conferir o voucher. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-2">
      <TextField
        label="Código do voucher"
        name="voucher"
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={30}
        autoFocus
        value={code}
        onChange={(e) => setCode(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault(); // Enter aplica o voucher, não envia o pedido
            void apply();
          }
        }}
        error={error}
        className="uppercase"
      />
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" onClick={() => void apply()} disabled={busy}>
          {busy ? "Conferindo…" : "Aplicar"}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setOpen(false);
            setError(undefined);
          }}
        >
          Cancelar
        </Button>
      </div>
    </div>
  );
}
