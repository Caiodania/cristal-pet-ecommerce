"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { forgetVoucher, rememberVoucherFromUrl, useSavedVoucher } from "@/lib/loja/voucher-guardado";

/**
 * Quem chega pelo link do voucher (…?voucher=AUMOR-XXXXXXXX) vê, em todas as páginas
 * da loja, que o presente está guardado e o que fazer. O carrinho aplica o código
 * sozinho. Some quando o pedido sai ou quando a pessoa tira o voucher.
 */
export function VoucherBanner() {
  const code = useSavedVoucher();
  const pathname = usePathname();

  // o link pode levar a qualquer página da loja (o padrão é /personalizar)
  useEffect(() => {
    rememberVoucherFromUrl();
  }, [pathname]);

  if (!code) return null;
  const inCart = pathname === "/carrinho";
  return (
    <aside aria-label="Seu voucher" className="border-b border-gold/50 bg-gold-mist">
      <div className="container-page flex flex-wrap items-center justify-center gap-x-4 gap-y-1 py-2 text-center text-sm">
        <p>
          <strong>Voucher {code} guardado:</strong>{" "}
          {inCart
            ? "com uma escultura no carrinho, ele entra sozinho no pedido e ela sai em 10 cm, de presente."
            : "crie a escultura do seu pet (em qualquer tamanho). No carrinho, ela sai em 10 cm, de presente."}
        </p>
        <span className="flex items-center gap-3">
          {!inCart && (
            <Link href="/personalizar" className="inline-flex min-h-11 items-center font-bold text-navy underline underline-offset-4">
              Criar a escultura
            </Link>
          )}
          <button
            type="button"
            onClick={forgetVoucher}
            className="inline-flex min-h-11 items-center text-ink-soft underline underline-offset-4"
          >
            Não usar agora<span className="sr-only"> (tira o voucher {code} deste aparelho)</span>
          </button>
        </span>
      </div>
    </aside>
  );
}
