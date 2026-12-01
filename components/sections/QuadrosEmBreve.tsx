import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { Accent, Section } from "@/components/ui/Section";

/**
 * O que /quadros e /quadros/personalizar mostram enquanto os quadros não estão à
 * venda (content/quadros.ts, `portraitsOnSale`). Quem tinha o link não cai num
 * erro: vê o aviso e o caminho para a escultura. A página fica fora do Google.
 */
export function QuadrosEmBreve() {
  return (
    <main id="conteudo">
      <PageHeader
        titleId="quadros-em-breve"
        eyebrow="Quadros personalizados"
        title={
          <>
            Os quadros chegam <Accent>em breve</Accent>
          </>
        }
        description="Por enquanto, a loja faz esculturas 3D do seu pet, com o nome dele em relevo na base."
      />
      <Section tone="snow" className="pt-6!">
        <div className="mx-auto grid max-w-xl justify-items-center gap-5 text-center">
          <p className="text-lead text-ink-soft">
            Crie a escultura agora: você envia a foto, vê a prévia e só então decide se quer pedir.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Button href="/personalizar" size="lg">
              Criar minha escultura
            </Button>
            <Button href="/" variant="secondary" size="lg">
              Ver a loja
            </Button>
          </div>
        </div>
      </Section>
    </main>
  );
}
