import type { Metadata } from "next";
import { CartView } from "@/components/store/CartView";
import { PageHeader } from "@/components/ui/PageHeader";
import { Accent, Section } from "@/components/ui/Section";

export const metadata: Metadata = {
  title: "Carrinho",
  robots: { index: false, follow: true },
};

export default function CarrinhoPage() {
  return (
    <main id="conteudo">
      <PageHeader
        titleId="carrinho-titulo"
        title={
          <>
            Seu <Accent>carrinho</Accent>
          </>
        }
        description="Confira os itens, envie o pedido e pague com Pix ou cartão pelo Mercado Pago."
      />
      <Section tone="snow" className="pt-6!">
        <CartView />
      </Section>
    </main>
  );
}
