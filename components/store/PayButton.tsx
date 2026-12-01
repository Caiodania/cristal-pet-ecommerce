"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/Status";
import { ApiError, api } from "@/lib/loja/api";
import { useConfig } from "@/lib/loja/useConfig";

/** Abre o pagamento do pedido no Mercado Pago (Pix, cartão ou saldo da conta). */
export function PayButton({
  code,
  token,
  label = "Pagar agora",
  size = "lg",
  initialError,
}: {
  code: string;
  token: string;
  label?: string;
  size?: "md" | "lg";
  /** Erro de uma tentativa anterior (ex.: o carrinho tentou abrir e não conseguiu). */
  initialError?: string;
}) {
  const config = useConfig();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError);
  const test = config?.payments && config.payments.mode !== "live";

  async function pay() {
    setBusy(true);
    setError(undefined);
    try {
      const { url } = await api.payOrder(code, token);
      window.location.assign(url);
      // segue "ocupado" até a página do Mercado Pago abrir
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Não foi possível abrir o pagamento. Tente de novo.");
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-3">
      {error && <Alert>{error}</Alert>}
      <Button size={size} onClick={() => void pay()} disabled={busy}>
        {busy ? "Abrindo o pagamento…" : label}
      </Button>
      <p className="text-sm text-ink-soft">
        Pix, cartão ou saldo, num ambiente seguro do Mercado Pago.
        {test && <strong className="block text-gold-deep">Modo de teste: nada é cobrado de verdade.</strong>}
      </p>
    </div>
  );
}
