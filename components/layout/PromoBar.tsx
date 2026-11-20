import Link from "next/link";
import { HeartMark } from "@/components/ui/decor";
import { promo } from "@/content/promocao";

/**
 * Faixa fina no topo da loja com a promoção da 2ª escultura. Rola junto com a
 * página (o cabeçalho, logo abaixo, é que fica fixo). Some quando não há promoção.
 */
export function PromoBar() {
  if (!promo) return null;
  return (
    <aside aria-label="Promoção" className="bg-pink-deep text-white">
      <p className="container-page flex min-h-10 flex-wrap items-center justify-center gap-x-3 gap-y-0.5 py-1.5 text-center text-sm font-semibold">
        <span className="inline-flex items-center gap-2">
          <HeartMark className="size-3.5 shrink-0" />
          {promo.headline}
        </span>
        <Link
          href="/personalizar"
          className="inline-flex min-h-8 items-center font-extrabold underline decoration-2 underline-offset-4 hover:decoration-gold"
        >
          Criar escultura
        </Link>
      </p>
    </aside>
  );
}
