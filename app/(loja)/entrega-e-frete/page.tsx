import type { Metadata } from "next";
import { FaBoxOpen, FaLocationDot, FaTruckFast } from "react-icons/fa6";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { Accent, Section } from "@/components/ui/Section";
import { site } from "@/content/site";
import { formatCents } from "@/lib/loja/estimativa";
import { shippingZones } from "@/lib/loja/frete";

// Fora do Google até o Alexandre confirmar os valores da tabela (TODO-CLIENTE em content/frete.ts).
export const metadata: Metadata = {
  title: "Entrega e frete",
  description: `Frete calculado pelo CEP, pago junto com o pedido. Retirada sem frete em ${site.address.city} - ${site.address.region}.`,
  robots: { index: false, follow: true },
};

/** A tabela de frete (content/frete.ts) e como a entrega funciona. */
export default function EntregaEFretePage() {
  const zones = shippingZones();
  return (
    <main id="conteudo">
      <PageHeader
        eyebrow="Entrega e frete"
        titleId="frete-titulo"
        title={
          <>
            Frete calculado <Accent>pelo CEP</Accent>
          </>
        }
        description="No carrinho, você digita o CEP e o frete aparece na hora. Ele é pago junto com a escultura, no Pix ou no cartão, pelo Mercado Pago."
      />
      <Section tone="snow" className="pt-6!">
        <div className="mx-auto grid max-w-3xl gap-10">
          <section aria-labelledby="tabela-titulo">
            <h2 id="tabela-titulo" className="font-display text-2xl font-extrabold">
              Valores por região
            </h2>
            <p className="mt-2 text-ink-soft">Um frete por pedido, qualquer que seja a quantidade de esculturas.</p>
            <ul className="mt-5 grid gap-3">
              {zones.map((zone) => (
                <Card as="li" key={zone.id} className="flex items-center justify-between gap-4">
                  <div>
                    <p className="font-display text-lg font-extrabold">{zone.label}</p>
                    <p className="text-sm text-ink-soft">{zone.areas}</p>
                  </div>
                  <p className="whitespace-nowrap font-display text-xl font-extrabold text-pink-deep">
                    {formatCents(zone.priceCents)}
                  </p>
                </Card>
              ))}
              <Card as="li" className="flex items-center justify-between gap-4">
                <div>
                  <p className="font-display text-lg font-extrabold">Retirada com a loja</p>
                  <p className="text-sm text-ink-soft">
                    Em {site.address.city} - {site.address.region}
                  </p>
                </div>
                <p className="whitespace-nowrap font-display text-xl font-extrabold text-navy">Sem frete</p>
              </Card>
            </ul>
          </section>

          <section aria-labelledby="como-titulo">
            <h2 id="como-titulo" className="font-display text-2xl font-extrabold">
              Como funciona
            </h2>
            <ul className="mt-5 grid gap-5 sm:grid-cols-3">
              <li className="grid content-start gap-2">
                <FaBoxOpen aria-hidden="true" className="text-3xl text-navy" />
                <p className="font-bold">Produção</p>
                <p className="text-sm text-ink-soft">
                  Depois do pagamento, a nossa equipe imprime a sua escultura. Cada etapa aparece em Meus pedidos.
                </p>
              </li>
              <li className="grid content-start gap-2">
                <FaTruckFast aria-hidden="true" className="text-3xl text-navy" />
                <p className="font-bold">Entrega</p>
                <p className="text-sm text-ink-soft">
                  Pronta, a escultura segue bem embalada para o endereço do pedido, com o frete já pago.
                </p>
              </li>
              <li className="grid content-start gap-2">
                <FaLocationDot aria-hidden="true" className="text-3xl text-navy" />
                <p className="font-bold">Retirada</p>
                <p className="text-sm text-ink-soft">
                  Se preferir buscar, avisamos quando a escultura estiver pronta em {site.address.city}.
                </p>
              </li>
            </ul>
          </section>

          <div className="flex flex-wrap gap-3">
            <Button href="/personalizar">Criar minha escultura</Button>
            <Button href="/meus-pedidos" variant="secondary">
              Meus pedidos
            </Button>
          </div>
        </div>
      </Section>
    </main>
  );
}
