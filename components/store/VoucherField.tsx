"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { ApiError, api } from "@/lib/loja/api";
import { normalizeVoucherCode, type VoucherCheckDto } from "@/lib/loja/tipos";

export type VoucherChoice = { id: string; title: string; details: string };

/**
 * "Tenho um voucher" no carrinho. Confere o código no servidor (que diz se vale,
 * se venceu, se já foi usado). O voucher vale UMA escultura de 10 cm, de presente:
 * com o código aplicado, o cliente escolhe qual escultura do carrinho sai em 10 cm.
 * O pedido confere tudo de novo: isto só serve para mostrar o total certo.
 * Fica dentro do formulário do pedido: Enter aplica o código, não envia o pedido.
 */
export function VoucherField({
  applied,
  onApply,
  onRemove,
  choices,
  chosenId,
  onChoose,
}: {
  applied?: VoucherCheckDto;
  onApply: (voucher: VoucherCheckDto) => void;
  onRemove: () => void;
  /** As esculturas do carrinho que podem virar a de 10 cm. */
  choices: VoucherChoice[];
  chosenId?: string;
  onChoose: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  if (applied) {
    const chosen = choices.find((c) => c.id === chosenId) ?? choices[0];
    return (
      <div className="grid gap-3 rounded-soft border-2 border-gold bg-gold-mist p-3">
        <div role="status" className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm">
            <span className="font-bold">Voucher {applied.code}</span> aplicado: uma escultura de 10 cm de presente.
          </p>
          <Button variant="ghost" size="sm" onClick={onRemove}>
            Remover<span className="sr-only"> o voucher</span>
          </Button>
        </div>
        {choices.length === 0 ? (
          <p className="text-sm font-semibold text-danger">
            O voucher vale uma escultura de 10 cm: crie uma escultura e adicione ao carrinho.
          </p>
        ) : choices.length === 1 ? (
          <p className="text-sm">
            A <strong>{chosen.title}</strong> sai em 10 cm, de graça. O tipo, a cor e o nome continuam os que você escolheu.
          </p>
        ) : (
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-semibold">Qual escultura vai sair em 10 cm, de presente?</legend>
            {choices.map((choice) => (
              <label
                key={choice.id}
                className="flex min-h-11 cursor-pointer items-start gap-3 rounded-soft border border-line bg-white p-3 text-sm has-[:checked]:border-navy has-[:checked]:ring-1 has-[:checked]:ring-navy"
              >
                <input
                  type="radio"
                  name="voucher-escultura"
                  value={choice.id}
                  checked={choice.id === chosen.id}
                  onChange={() => onChoose(choice.id)}
                  className="mt-0.5 size-4 shrink-0 accent-navy"
                />
                <span>
                  <span className="block font-semibold">{choice.title}</span>
                  <span className="block text-ink-soft">{choice.details}</span>
                </span>
              </label>
            ))}
            <p className="text-sm text-ink-soft">As outras seguem no tamanho que você escolheu.</p>
          </fieldset>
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
