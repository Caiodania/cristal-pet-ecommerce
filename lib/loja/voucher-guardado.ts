"use client";

// O voucher que chegou pelo link do dono (/personalizar?voucher=AUMOR-XXXXXXXX):
// fica guardado neste navegador até o pedido sair, para o cliente não precisar
// digitar nada. O carrinho aplica sozinho (e o servidor confere, como sempre).

import { useSyncExternalStore } from "react";
import { VOUCHER_CODE_PATTERN, normalizeVoucherCode } from "./tipos";
import { createLocalStore } from "./armazenamento";

const store = createLocalStore<string | null>("cp:voucher:v1", null, (value) =>
  typeof value === "string" && VOUCHER_CODE_PATTERN.test(value) ? value : null,
);

/** O código guardado (ou null). */
export function useSavedVoucher(): string | null {
  return useSyncExternalStore(store.subscribe, store.get, store.getServerSnapshot);
}

export const savedVoucher = () => store.get();
export const forgetVoucher = () => store.set(null);

/**
 * Lê `?voucher=` do endereço, guarda e tira do endereço (quem compartilhar a
 * página não espalha o código). Devolve o código guardado, se veio um válido.
 */
export function rememberVoucherFromUrl(): string | undefined {
  const url = new URL(window.location.href);
  const raw = url.searchParams.get("voucher");
  if (raw === null) return undefined;
  url.searchParams.delete("voucher");
  window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  const code = normalizeVoucherCode(raw);
  if (!VOUCHER_CODE_PATTERN.test(code)) return undefined;
  store.set(code);
  return code;
}
