import type { Metadata } from "next";
import { ContactChannels, LegalPage, StoreIdentity, TextLink, type LegalSection } from "@/components/sections/LegalPage";
import { catalog, previewsPerAccount } from "@/content/estatua";
import { aiDifferences } from "@/content/ia";
import { promo } from "@/content/promocao";
import { site } from "@/content/site";

// As regras de compra daqui precisam bater com o site (carrinho, painel,
// servidor). A seção #ia é o destino dos links "Saiba mais" do configurador e do
// carrinho (content/ia.ts). noindex até a revisão jurídica (TODO-CLIENTE).
export const metadata: Metadata = {
  title: "Termos de uso",
  description: `As regras para usar o site da ${site.name} e pedir uma escultura 3D do seu pet.`,
  robots: { index: false, follow: true },
};

const installments = catalog.installments ? `, cartão de crédito em até ${catalog.installments}x sem juros` : ", cartão de crédito";

const sections: LegalSection[] = [
  {
    id: "sobre",
    title: "Sobre estes termos",
    content: (
      <>
        <p>
          Estes termos valem para quem usa o site e compra esculturas 3D na {site.name}. A loja é <StoreIdentity />.
        </p>
        <p>
          Ao criar a conta ou fazer um pedido, você declara que leu e aceita estes termos, a{" "}
          <TextLink href="/politica-de-privacidade">Política de privacidade</TextLink> e as regras de{" "}
          <TextLink href="/trocas-e-devolucoes">Trocas e devoluções</TextLink>. Para criar uma conta e comprar, é preciso
          ter 18 anos ou mais.
        </p>
      </>
    ),
  },
  {
    id: "como-funciona",
    title: "Como funciona",
    content: (
      <ol>
        <li>Você escolhe o tamanho, o tipo, a cor e o nome que vai na base.</li>
        <li>Cria uma conta grátis e envia uma foto do seu pet.</li>
        <li>
          Uma inteligência artificial cria a prévia da escultura. Você confere e, se não gostar, gera outra (até{" "}
          {previewsPerAccount} prévias grátis por conta).
        </li>
        <li>Gostou? Coloca no carrinho, escolhe entrega ou retirada e paga pelo Mercado Pago.</li>
        <li>
          Com o pagamento aprovado, a escultura entra na produção: o modelo 3D é criado a partir da prévia e a nossa
          equipe imprime a peça. Você acompanha cada etapa em &quot;Meus pedidos&quot;.
        </li>
        <li>A escultura vai para o endereço do pedido, ou você busca com a gente.</li>
      </ol>
    ),
  },
  {
    id: "ia",
    title: "A escultura é feita com inteligência artificial",
    highlight: true,
    content: (
      <>
        <p>
          <strong>Leia com atenção: isso define o que você está comprando.</strong>
        </p>
        <ul>
          <li>
            A prévia é criada automaticamente por inteligência artificial a partir da foto que você envia. Ela é uma{" "}
            <strong>interpretação artística do seu pet, não uma cópia exata</strong> nem uma fotografia em 3D.
          </li>
          <li>
            O modelo 3D usado na impressão também é criado por inteligência artificial, a partir da prévia que você
            aprovou, e a nossa equipe o prepara para a impressão.
          </li>
          <li>
            A escultura segue a prévia aprovada: o animal, a pose, o tipo, a cor do filamento e o nome na base. Ainda
            assim, pode haver diferenças em relação ao pet real e à prévia:
            <ul className="mt-1.5">
              {aiDifferences.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </li>
          <li>
            O nome é gravado em relevo na base pela nossa equipe, com a mesma letra para todos os pedidos e exatamente
            como você digitou: confira antes de pedir. Nomes longos ficam com letras menores, sobretudo na escultura
            Pequena.
          </li>
          <li>
            O resultado depende da foto: fotos escuras, tremidas, de longe ou com mais de um animal geram prévias piores.
          </li>
          <li>
            Você vê a prévia antes de pedir e pode gerar outra se não gostar. Ao fazer o pedido, você confirma que
            aprovou a prévia e que entendeu essas características.
          </li>
        </ul>
        <p>
          Diferenças dentro desses limites são próprias deste tipo de produto e não são defeito. Já uma escultura de
          outro animal, em outra pose, em outra cor de filamento, em outro tamanho ou com o nome errado é diferente do
          pedido: nesse caso, refazemos ou devolvemos o valor (veja{" "}
          <TextLink href="/trocas-e-devolucoes">Trocas e devoluções</TextLink>).
        </p>
      </>
    ),
  },
  {
    id: "conta",
    title: "A sua conta",
    content: (
      <ul>
        <li>Use dados verdadeiros. A conta é pessoal e a senha é só sua.</li>
        <li>
          Cada conta pode gerar até {previewsPerAccount} prévias grátis. Uma prévia que falha não conta. Se precisar de
          mais, fale com a gente.
        </li>
        <li>
          Não é permitido criar várias contas para ganhar prévias, usar robôs ou tentar burlar os limites do site.
          Podemos suspender a conta usada assim.
        </li>
      </ul>
    ),
  },
  {
    id: "fotos",
    title: "As fotos que você envia",
    content: (
      <ul>
        <li>Envie só fotos do seu pet que você tirou ou que tem o direito de usar.</li>
        <li>
          Não envie fotos com pessoas (principalmente crianças), documentos ou conteúdo ofensivo, violento ou ilegal.
        </li>
        <li>Podemos recusar uma foto que não sirva para a escultura ou que desrespeite estes termos.</li>
        <li>
          A foto continua sendo sua. Você nos autoriza a usá-la só para criar a prévia e produzir o seu pedido (veja a{" "}
          <TextLink href="/politica-de-privacidade">Política de privacidade</TextLink>).
        </li>
      </ul>
    ),
  },
  {
    id: "precos",
    title: "Preços, pagamento e descontos",
    content: (
      <ul>
        <li>
          Os preços estão em reais e dependem só do tamanho. O preço que vale é o do momento do pedido, que fica
          gravado nele.
        </li>
        <li>
          O pagamento é feito pelo Mercado Pago: Pix{installments} ou saldo da conta. O frete entra no mesmo pagamento.
          A loja não vê nem guarda os dados do cartão.
        </li>
        <li>O pedido só entra em produção depois que o pagamento é aprovado.</li>
        {promo && <li>Promoção: {promo.rule}</li>}
        <li>
          Voucher: vale {catalog.voucherDiscountPct}% de desconto nas esculturas do pedido (não no frete), uma vez por
          conta, dentro da validade dele.
        </li>
        <li>
          Se um preço aparecer claramente errado por falha do site, avisamos você antes de produzir: você escolhe entre
          pagar o preço certo ou cancelar, com a devolução de todo o valor.
        </li>
      </ul>
    ),
  },
  {
    id: "producao-entrega",
    title: "Produção e entrega",
    content: (
      <p>
        A escultura é impressa em 3D em PLA (um plástico de origem vegetal), numa cor só, a do filamento escolhido.
        Frete, prazos, retirada e o recebimento da peça estão em{" "}
        <TextLink href="/entrega-e-frete">Entrega e frete</TextLink>.
      </p>
    ),
  },
  {
    id: "cancelamento",
    title: "Cancelamento, trocas e garantia",
    content: (
      <p>
        Você pode cancelar com a devolução de todo o valor enquanto o pedido não estiver &quot;Em produção&quot;. Se a
        peça chegar quebrada, com defeito ou diferente do pedido, refazemos ou devolvemos o valor. As regras completas
        estão em <TextLink href="/trocas-e-devolucoes">Trocas e devoluções</TextLink>.
      </p>
    ),
  },
  {
    id: "direitos-imagens",
    title: "Direitos sobre textos e imagens",
    content: (
      <ul>
        <li>Os textos, a marca, o logo e as imagens do site são da {site.name}: não copie sem autorização.</li>
        <li>A foto do seu pet é sua. A prévia e a escultura são feitas para você, para uso pessoal.</li>
        <li>
          Não usamos a foto, a prévia nem a escultura do seu pet para divulgar a loja sem a sua autorização.
        </li>
      </ul>
    ),
  },
  {
    id: "responsabilidades",
    title: "Responsabilidades",
    content: (
      <ul>
        <li>
          O site pode ficar fora do ar por manutenção ou por falha dos serviços que usamos (inteligência artificial,
          pagamento, hospedagem). Fazemos o possível para resolver rápido.
        </li>
        <li>
          Você é responsável pelos dados que informa: o nome na base, o endereço, o CEP e o telefone. Confira tudo antes
          de pagar.
        </li>
        <li>Nada nestes termos limita os seus direitos pelo Código de Defesa do Consumidor.</li>
      </ul>
    ),
  },
  {
    id: "mudancas",
    title: "Mudanças nestes termos",
    content: (
      <p>
        Podemos atualizar estes termos quando o site mudar. A data da última atualização fica no topo da página. Um
        pedido já feito segue os termos da data em que foi feito.
      </p>
    ),
  },
  {
    id: "lei",
    title: "Lei e foro",
    content: (
      <p>
        Estes termos seguem a lei brasileira, incluindo o Código de Defesa do Consumidor. Qualquer questão pode ser
        levada ao foro da cidade onde você mora. Antes disso, fale com a gente <ContactChannels />: quase sempre
        resolvemos por conversa.
      </p>
    ),
  },
];

export default function TermosDeUsoPage() {
  return (
    <LegalPage
      title="Termos de uso"
      intro={`As regras para usar o site da ${site.name} e pedir uma escultura 3D do seu pet.`}
      sections={sections}
    />
  );
}
