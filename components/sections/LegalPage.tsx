import type { ReactNode } from "react";
import Link from "next/link";
import { ContactButton } from "@/components/ui/CtaButtons";
import { TodoTag } from "@/components/ui/Placeholder";
import { PageHeader } from "@/components/ui/PageHeader";
import { Section } from "@/components/ui/Section";
import { site } from "@/content/site";
import { cn } from "@/lib/cn";
import { buildWhatsAppUrl } from "@/lib/contato";

export type LegalSection = {
  /** Âncora da seção (os links "Saiba mais" apontam para cá, ex.: /termos-de-uso#ia). */
  id: string;
  title: string;
  content: ReactNode;
  /** Seção em destaque (fundo dourado): o que o cliente precisa ler antes de comprar. */
  highlight?: boolean;
};

/** Data da última revisão dos textos legais (aparece no topo de cada página). */
export const LEGAL_UPDATED = "14 de dezembro de 2026";

/** Estilo do texto corrido das páginas legais: parágrafos, listas, destaques e links. */
export const legalProse =
  "grid gap-3 [&_strong]:font-bold [&_strong]:text-ink [&_ul]:grid [&_ul]:list-disc [&_ul]:gap-1.5 [&_ul]:pl-5 [&_ol]:grid [&_ol]:list-decimal [&_ol]:gap-1.5 [&_ol]:pl-5 [&_a]:font-semibold [&_a]:text-pink-deep [&_a]:underline [&_a]:underline-offset-4";

/** Link interno no meio do texto. */
export function TextLink({ href, children }: { href: string; children: ReactNode }) {
  return <Link href={href}>{children}</Link>;
}

/**
 * Quem é a loja (controladora dos dados e fornecedora). A razão social e o CNPJ
 * ainda não chegaram (TODO-CLIENTE em content/site.ts): aparecem como "A definir".
 */
export function StoreIdentity() {
  return (
    <>
      a {site.name} (razão social e CNPJ: <TodoTag todo="TODO-CLIENTE: razão social e CNPJ da loja" />), com endereço na{" "}
      {site.address.street}, {site.address.city} - {site.address.region}
    </>
  );
}

/** Os canais de contato, no meio do texto. */
export function ContactChannels() {
  const whatsapp = buildWhatsAppUrl();
  return (
    <>
      pelo e-mail <a href={`mailto:${site.email}`}>{site.email}</a>
      {whatsapp && site.whatsapp && (
        <>
          {" "}
          ou pelo WhatsApp{" "}
          <a href={whatsapp} target="_blank" rel="noopener noreferrer">
            {site.whatsapp.display}
            <span className="sr-only"> (abre em nova aba)</span>
          </a>
        </>
      )}
    </>
  );
}

/**
 * Página legal: índice no topo, seções numeradas com âncora e o contato no fim.
 * Os textos ficam em cada rota (app/(loja)/…/page.tsx). Antes de mudar uma regra
 * de compra aqui, confira se o site faz o mesmo (carrinho, painel, servidor).
 */
export function LegalPage({
  title,
  intro,
  sections,
  children,
}: {
  title: string;
  intro: string;
  sections: LegalSection[];
  /** Conteúdo antes das seções (ex.: a tabela de frete). */
  children?: ReactNode;
}) {
  return (
    <main id="conteudo">
      <PageHeader titleId="legal-titulo" title={title} description={intro} />
      <Section tone="snow" className="pt-6!">
        <div className="mx-auto max-w-3xl">
          <p className="text-sm text-ink-soft">Última atualização: {LEGAL_UPDATED}</p>

          {children}

          <nav aria-labelledby="indice-titulo" className="mt-8 rounded-card bg-pearl p-5">
            <h2 id="indice-titulo" className="font-display text-lg font-extrabold">
              Nesta página
            </h2>
            <ol className="mt-3 grid list-decimal gap-1.5 pl-5 text-ink-soft">
              {sections.map((section) => (
                <li key={section.id}>
                  <a href={`#${section.id}`} className="font-semibold text-pink-deep underline underline-offset-4">
                    {section.title}
                  </a>
                </li>
              ))}
            </ol>
          </nav>

          <div className="mt-10 grid gap-10">
            {sections.map((section, index) => (
              <section
                key={section.id}
                id={section.id}
                aria-labelledby={`${section.id}-titulo`}
                className={cn("scroll-mt-28", section.highlight && "rounded-card border-2 border-gold-deep bg-gold-mist p-5 sm:p-6")}
              >
                <h2 id={`${section.id}-titulo`} className="font-display text-2xl font-extrabold">
                  {index + 1}. {section.title}
                </h2>
                <div className={cn("mt-3", legalProse, section.highlight ? "text-ink" : "text-ink-soft")}>{section.content}</div>
              </section>
            ))}
          </div>

          <div className="mt-12 rounded-card bg-pearl p-6">
            <p className="font-display text-xl font-extrabold">Ficou alguma dúvida?</p>
            <p className="mt-2 text-ink-soft [&_a]:break-all [&_a]:font-semibold [&_a]:text-pink-deep [&_a]:underline [&_a]:underline-offset-4">
              Fale com a gente <ContactChannels />. Respondemos {site.hoursSentence}.
            </p>
            <ContactButton
              variant="secondary"
              size="md"
              message={site.contactMessages.duvida}
              subject={`Dúvida sobre ${title.toLowerCase()} (${site.shortName})`}
              className="mt-4"
            />
          </div>
        </div>
      </Section>
    </main>
  );
}
