import Link from "next/link";
import { aiDifferences, aiShortNotice, aiTermsHref } from "@/content/ia";
import { cn } from "@/lib/cn";

const linkClass = "font-semibold text-pink-deep underline underline-offset-4";

/** "Saiba mais": abre os termos numa aba nova, para não perder a criação em andamento. */
function MoreLink() {
  return (
    <Link href={aiTermsHref} target="_blank" className={linkClass}>
      Saiba mais
      <span className="sr-only"> sobre a escultura feita com inteligência artificial (abre em nova aba)</span>
    </Link>
  );
}

/**
 * O aviso de que a prévia (e a escultura) é feita com inteligência artificial.
 * `compact`: uma frase, antes de enviar a foto. `full`: com o que pode mudar,
 * logo abaixo da prévia, antes do "Gostei! Adicionar ao carrinho".
 */
export function AiNotice({ variant = "compact", className }: { variant?: "compact" | "full"; className?: string }) {
  if (variant === "compact") {
    return (
      <p className={cn("rounded-soft bg-pearl p-4 text-sm text-ink", className)}>
        <strong>Feita com inteligência artificial.</strong> {aiShortNotice} <MoreLink />
      </p>
    );
  }
  return (
    <section aria-labelledby="ia-titulo" className={cn("rounded-soft bg-pearl p-4 text-sm text-ink", className)}>
      <h3 id="ia-titulo" className="font-bold">
        Imagem criada por inteligência artificial
      </h3>
      <p className="mt-1">
        A sua escultura segue esta prévia, mas é uma interpretação artística, não uma cópia exata do seu pet. Antes de
        pedir, saiba que:
      </p>
      <ul className="mt-2 grid list-disc gap-1 pl-5">
        {aiDifferences.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      <p className="mt-2">
        Não gostou? Gere outra prévia antes de pedir. <MoreLink />
      </p>
    </section>
  );
}
