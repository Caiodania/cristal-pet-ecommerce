import { Button } from "@/components/ui/Button";
import { HeartMark } from "@/components/ui/decor";
import { promo } from "@/content/promocao";
import { formatCents } from "@/lib/loja/estimativa";

/**
 * Lembrete da promoção no carrinho: com UMA escultura paga, convida a levar outra
 * (e diz quanto ganha); com a promoção já valendo, mostra quanto o cliente economizou.
 */
export function PromoNudge({ paidSculptures, discountCents }: { paidSculptures: number; discountCents: number }) {
  if (!promo) return null;

  if (discountCents > 0) {
    return (
      <p role="status" className="flex items-start gap-2 rounded-soft border-2 border-gold bg-gold-mist p-4 font-semibold">
        <HeartMark className="mt-1 size-4 shrink-0 text-pink-deep" />
        <span>
          Promoção aplicada: {formatCents(discountCents)} de desconto a partir da 2ª escultura.
        </span>
      </p>
    );
  }

  if (paidSculptures !== 1) return null;
  return (
    <div className="grid gap-3 rounded-card border-2 border-dashed border-pink-deep/50 bg-pink-mist p-5 sm:flex sm:items-center sm:justify-between sm:gap-6">
      <div>
        <p className="font-display text-lg font-extrabold">Leve mais uma e ganhe {promo.pct}% de desconto</p>
        <p className="mt-1 text-sm text-ink-soft">
          Com 2 esculturas no pedido, a mais barata sai com {promo.pct}% de desconto. Que tal eternizar outro amigo, ou o
          mesmo em outra pose?
        </p>
      </div>
      <Button href="/personalizar" size="md" className="shrink-0">
        Criar outra escultura
      </Button>
    </div>
  );
}
