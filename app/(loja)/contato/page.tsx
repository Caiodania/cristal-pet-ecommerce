import type { Metadata } from "next";
import { FaClock, FaEnvelope, FaLocationDot, FaWhatsapp } from "react-icons/fa6";
import { Card } from "@/components/ui/Card";
import { ContactButton } from "@/components/ui/CtaButtons";
import { PageHeader } from "@/components/ui/PageHeader";
import { Accent, Section } from "@/components/ui/Section";
import { site } from "@/content/site";
import { cn } from "@/lib/cn";
import { buildWhatsAppUrl } from "@/lib/contato";

// Provisório: título e descrição finais de SEO entram na etapa de SEO.
// Sem WhatsApp da loja (site.whatsapp vazio), o contato é só pelo e-mail.
export const metadata: Metadata = {
  title: "Contato",
  description: `Fale com a ${site.shortName} ${site.whatsapp ? "pelo WhatsApp ou e-mail" : "pelo e-mail"}. Atendimento de segunda a sexta, das 8h às 17h, e aos sábados, das 8h às 13h.`,
  alternates: { canonical: "/contato" },
};

const linkClass = "inline-flex min-h-11 items-center font-semibold text-navy underline underline-offset-4";

// O formulário de contato (Netlify Forms, com honeypot) entra na etapa de formulários.
export default function ContatoPage() {
  const whatsapp = buildWhatsAppUrl();
  return (
    <main id="conteudo">
      <PageHeader
        eyebrow="Contato"
        titleId="contato-titulo"
        title={
          <>
            Fale com a <Accent>{site.shortName}</Accent>
          </>
        }
        description={
          whatsapp
            ? `O jeito mais rápido é o WhatsApp. Atendemos ${site.hoursSentence}.`
            : `Mande um e-mail para a gente. Respondemos ${site.hoursSentence}.`
        }
      />
      <Section tone="snow" className="pt-6!">
        <div className="flex justify-center">
          <ContactButton message={site.contactMessages.duvida} subject={`Dúvida sobre a escultura (${site.shortName})`} />
        </div>

        <ul className={cn("mx-auto mt-12 grid max-w-4xl gap-5", whatsapp ? "sm:grid-cols-2" : "md:grid-cols-3")}>
          {whatsapp && site.whatsapp && (
            <Card as="li">
              <FaWhatsapp aria-hidden="true" className="text-3xl text-navy" />
              <h2 className="mt-3 font-display text-xl font-extrabold">WhatsApp</h2>
              <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={linkClass}>
                {site.whatsapp.display}
                <span className="sr-only"> (abre em nova aba)</span>
              </a>
            </Card>
          )}

          <Card as="li">
            <FaEnvelope aria-hidden="true" className="text-3xl text-navy" />
            <h2 className="mt-3 font-display text-xl font-extrabold">E-mail</h2>
            <a href={`mailto:${site.email}`} className={`${linkClass} break-all`}>
              {site.email}
            </a>
          </Card>

          <Card as="li">
            <FaClock aria-hidden="true" className="text-3xl text-navy" />
            <h2 className="mt-3 font-display text-xl font-extrabold">Horário</h2>
            <ul className="text-ink-soft">
              {site.hours.map((line) => (
                <li key={line.days}>
                  <span className="font-semibold text-ink">{line.days}:</span> {line.time}
                </li>
              ))}
            </ul>
          </Card>

          <Card as="li">
            <FaLocationDot aria-hidden="true" className="text-3xl text-navy" />
            <h2 className="mt-3 font-display text-xl font-extrabold">Endereço</h2>
            <address className="not-italic text-ink-soft">
              {site.address.street}, {site.address.city} - {site.address.region}
            </address>
          </Card>
        </ul>
      </Section>
    </main>
  );
}
