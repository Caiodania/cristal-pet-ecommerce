import type { Metadata } from "next";
import { ContactChannels, LegalPage, TextLink, type LegalSection } from "@/components/sections/LegalPage";
import { site } from "@/content/site";

// TODO-CLIENTE (revisão jurídica): a regra de desistência de um produto feito sob
// medida. Aqui ela é: cancelamento com reembolso integral até o pedido entrar
// "Em produção"; depois, só por defeito ou peça diferente do pedido. O art. 49 do
// CDC (arrependimento em 7 dias nas compras pela internet) não traz exceção
// expressa para produtos personalizados: um advogado precisa confirmar esta regra
// antes de a loja contar com ela. Mudou a regra? Mude também o FAQ e os termos.
// noindex até a revisão jurídica.
export const metadata: Metadata = {
  title: "Trocas e devoluções",
  description: `Cancelamento, defeitos, garantia e reembolso das esculturas da ${site.name}, feitas sob medida a partir da foto do seu pet.`,
  robots: { index: false, follow: true },
};

const sections: LegalSection[] = [
  {
    id: "sob-medida",
    title: "Um produto feito sob medida",
    content: (
      <p>
        Cada escultura é única: ela é feita a partir da foto do seu pet, com o nome que você escolheu, depois que você
        aprova a prévia. Por isso, as regras de cancelamento são diferentes das de um produto de prateleira. Antes de
        pedir, confira a prévia, o tamanho, a cor e o nome.
      </p>
    ),
  },
  {
    id: "cancelamento",
    title: "Cancelar o pedido",
    content: (
      <ul>
        <li>
          <strong>Antes de pagar:</strong> o pedido não é produzido. Se quiser, avise a gente e cancelamos.
        </li>
        <li>
          <strong>Depois de pagar, enquanto o pedido não estiver &quot;Em produção&quot;:</strong> você pode cancelar e
          recebe todo o valor de volta, inclusive o frete. Peça <ContactChannels />, com o código do pedido (CP-…).
        </li>
        <li>
          <strong>Depois que a produção começa:</strong> como a escultura é personalizada (tem a imagem e o nome do seu
          pet) e não pode ser vendida para outra pessoa, não é possível desistir da compra, a não ser nos casos de defeito
          ou de peça diferente do pedido (abaixo).
        </li>
      </ul>
    ),
  },
  {
    id: "defeito",
    title: "Peça com defeito, quebrada ou diferente do pedido",
    content: (
      <>
        <p>Você tem direito a uma peça perfeita e igual ao que pediu. É defeito ou divergência:</p>
        <ul>
          <li>a peça chegar quebrada ou danificada;</li>
          <li>uma falha de impressão que prejudique a aparência, como partes faltando, deformadas ou soltas;</li>
          <li>a cor do filamento, o tamanho ou o tipo diferentes do pedido;</li>
          <li>o nome na base diferente do que você digitou;</li>
          <li>a escultura não corresponder à prévia aprovada (por exemplo, outro animal ou outra pose).</li>
        </ul>
        <p>
          <strong>Não são defeito</strong> as características de uma escultura feita com inteligência artificial e
          impressa em 3D, que você aceitou ao aprovar a prévia: diferenças em relação ao pet real dentro do que a prévia
          mostrava, o lado que a foto não mostrava imaginado pela IA, as linhas finas das camadas da impressão, pequenas
          marcas dos suportes da impressão, a cor um pouco diferente da tela e detalhes mais simples nas peças menores
          (veja os <TextLink href="/termos-de-uso#ia">Termos de uso</TextLink>).
        </p>
      </>
    ),
  },
  {
    id: "como-pedir",
    title: "Como pedir a troca",
    content: (
      <>
        <ol>
          <li>
            Fale com a gente <ContactChannels />, com o código do pedido.
          </li>
          <li>
            Mande fotos da peça e, se ela chegou danificada, também da embalagem. Nesse caso, avise o quanto antes, de
            preferência em até 7 dias do recebimento, e guarde a embalagem.
          </li>
          <li>Se precisarmos ver a peça, combinamos a devolução, com o frete por nossa conta.</li>
        </ol>
        <p>
          Pelo Código de Defesa do Consumidor (art. 26), você tem até 90 dias, contados da entrega, para reclamar de um
          defeito aparente. Se o defeito só aparecer depois, os 90 dias contam a partir de quando ele aparecer.
        </p>
      </>
    ),
  },
  {
    id: "solucao",
    title: "Como resolvemos",
    content: (
      <ul>
        <li>Refazemos a escultura sem custo para você, com o frete por nossa conta.</li>
        <li>
          Se não resolvermos em até 30 dias, você escolhe: uma peça nova, a devolução do valor pago ou um desconto
          proporcional no preço (art. 18 do Código de Defesa do Consumidor).
        </li>
      </ul>
    ),
  },
  {
    id: "reembolso",
    title: "Reembolso",
    content: (
      <p>
        O reembolso é feito pelo Mercado Pago, no mesmo meio do pagamento. No Pix, o valor volta para a conta que pagou.
        No cartão, o estorno aparece na fatura no prazo do banco que emitiu o cartão (pode levar até duas faturas).
      </p>
    ),
  },
  {
    id: "cuidados",
    title: "Cuidados com a escultura",
    content: (
      <>
        <p>A escultura é de PLA, um plástico que amolece com o calor. Para ela durar:</p>
        <ul>
          <li>não deixe no sol forte, dentro do carro ou perto de fontes de calor;</li>
          <li>limpe com um pano macio e seco, ou levemente úmido;</li>
          <li>evite quedas e batidas: orelhas, rabo e patas são as partes mais finas;</li>
          <li>ela é um objeto de decoração, não um brinquedo para crianças ou animais.</li>
        </ul>
        <p>Danos causados por calor, quedas ou mau uso depois da entrega não são defeito de fabricação.</p>
      </>
    ),
  },
];

export default function TrocasEDevolucoesPage() {
  return (
    <LegalPage
      title="Trocas e devoluções"
      intro="Como funcionam o cancelamento, as trocas, a garantia e o reembolso das esculturas, que são feitas sob medida a partir da foto do seu pet."
      sections={sections}
    />
  );
}
