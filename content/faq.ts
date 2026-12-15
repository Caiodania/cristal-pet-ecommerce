// Perguntas frequentes da loja. Ficam em dados (e não no componente) porque o
// build também as usa para gerar o FAQPage do Google (etapa de SEO): as
// respostas são texto simples, sem JSX.
//
// Só dizem o que já está decidido. Tamanhos e preços vêm do catálogo
// (content/estatua.ts); prazo e material entram quando o cliente passar
// (TODO-CLIENTE).

import { formatCents } from "../lib/loja/estimativa";
import { shippingZones } from "../lib/loja/frete";
import { deliveryTime } from "./frete";
import { catalog, previewsPerAccount } from "./estatua";
import { promo } from "./promocao";
import { contactVia, site } from "./site";

/** "Pequena (10 cm), R$ 149,00; Média (15 cm), R$ 199,00 e Grande (20 cm), R$ 240,00" */
const sizesAndPrices = catalog.sizes
  .map((s) => `${s.label}${s.cm ? ` (${s.cm} cm)` : ""}, ${formatCents(s.priceCents)}`)
  .join("; ")
  .replace(/; (?=[^;]*$)/, " e ");
/** "de R$ 10,00 a R$ 50,00 conforme a região" (a tabela fica em content/frete.ts) */
const fretePrices = shippingZones().map((z) => z.priceCents);
const freteRange = `de ${formatCents(Math.min(...fretePrices))} a ${formatCents(Math.max(...fretePrices))} conforme a região`;
const installmentsNote = catalog.installments ? `, à vista ou em até ${catalog.installments}x sem juros` : "";

export type FaqItem = { question: string; answer: string };

export const faq: FaqItem[] = [
  {
    question: "Como funciona o pedido da escultura?",
    answer:
      "Tudo pelo site. Você escolhe as opções, cria uma conta grátis, envia a foto do seu pet e vê a prévia da escultura. Se gostar, adiciona ao carrinho, informa o endereço (o frete é calculado pelo CEP) ou escolhe retirar com a gente, e paga no Pix ou no cartão, pelo Mercado Pago. Depois é só acompanhar em \"Meus pedidos\".",
  },
  {
    question: "Quanto custa a escultura? Quais são os tamanhos?",
    answer: `O preço depende só do tamanho (o tipo e a cor não mudam o valor): ${sizesAndPrices}${installmentsNote}. O frete é calculado pelo CEP no carrinho, ${freteRange}, e a retirada não tem frete.`,
  },
  ...(promo
    ? [
        {
          question: "Tem desconto se eu pedir mais de uma escultura?",
          answer: `Tem: ${promo.rule} O desconto aparece sozinho no carrinho.`,
        },
      ]
    : []),
  {
    question: "Ganhei um voucher. Como uso?",
    answer:
      `O voucher vale ${catalog.voucherDiscountPct}% de desconto nas esculturas do pedido. Crie a escultura do seu pet e adicione ao carrinho. Antes de enviar o pedido, toque em "Tenho um voucher" e digite o código: o desconto aparece no total. Com 2 ou mais esculturas, ele vem por cima do desconto da 2ª escultura. O frete não tem desconto. Cada conta usa o mesmo voucher uma vez.`,
  },
  {
    question: "Como devo tirar a foto do meu pet?",
    answer:
      "Use uma foto com um pet só, de preferência de corpo inteiro, com boa iluminação e fundo simples. Quanto mais nítida a foto, mais fiel fica a escultura.",
  },
  {
    question: "A escultura fica idêntica ao meu pet?",
    answer:
      "Não exatamente, e é importante saber disso antes de pedir. A prévia é criada por inteligência artificial a partir da sua foto: é uma interpretação artística do seu pet, não uma cópia exata. Detalhes do pelo e marquinhas podem sair simplificados, o lado que a foto não mostra é imaginado pela IA e a escultura sai numa cor só, a do filamento escolhido. Por isso você vê a prévia antes de pedir e pode gerar outra se não gostar.",
  },
  {
    question: "A prévia é igual à escultura final?",
    answer:
      "A escultura segue a prévia que você aprovou: a pose, o tipo, a cor e o nome. O modelo 3D também é feito com inteligência artificial, a partir da prévia, e a peça é impressa em 3D. Por isso, pequenas diferenças são normais: aparecem as linhas finas das camadas da impressão, a cor pode variar um pouco da tela e detalhes muito finos ficam mais simples nas peças menores. Se algo precisar de ajuste antes da impressão, a nossa equipe fala com você.",
  },
  {
    question: "Quem faz a escultura?",
    answer:
      "A escultura é impressa em 3D pela nossa própria equipe, a partir do modelo criado com a prévia que você aprovou.",
  },
  {
    question: "Posso cancelar ou trocar a escultura?",
    answer:
      "Enquanto o pedido não estiver \"Em produção\", você pode cancelar e recebe todo o valor de volta. Como cada escultura é feita sob medida para o seu pet, depois que a produção começa não dá para desistir. Se a peça chegar quebrada, com defeito ou diferente do pedido, nós refazemos sem custo ou devolvemos o valor. As regras completas estão na página \"Trocas e devoluções\".",
  },
  {
    question: "Como é feito o pagamento?",
    answer:
      "Pelo site, com o Mercado Pago: Pix, cartão de crédito em até 6x ou saldo da conta. Os dados do cartão são digitados na página segura do Mercado Pago: a loja não vê nem guarda esses dados. O frete da entrega já entra no mesmo pagamento.",
  },
  {
    question: "E o prazo e a entrega?",
    answer:
      `O prazo de entrega é ${deliveryTime} depois da confirmação do pagamento, já contando a produção e o transporte. Cada etapa aparece em "Meus pedidos". Na entrega, a escultura segue para o endereço do pedido, com o frete já pago no site; na retirada, avisamos quando estiver pronta e combinamos com você o local e o horário. Os valores do frete por região estão na página "Entrega e frete".`,
  },
  {
    question: "Preciso criar conta? Quantas prévias posso gerar?",
    answer: `Você navega pelo site sem conta. Para gerar a prévia, cria uma conta grátis, com e-mail e senha. Cada conta pode gerar até ${previewsPerAccount} prévias sem pagar nada: se não gostar do resultado, gera outra. Precisa de mais? É só falar com a gente ${contactVia}. Só pede a escultura quem gostar.`,
  },
  {
    question: "O que acontece com a foto do meu pet?",
    answer:
      "A foto fica ligada à sua conta e é usada apenas para gerar a prévia e a escultura do seu pedido. Os detalhes estão na política de privacidade.",
  },
  {
    question: "Como acompanho o meu pedido?",
    answer: `Em "Meus pedidos", na sua conta, você vê todos os pedidos e o andamento de cada um, em qualquer aparelho. Se tiver alguma dúvida, fale com a gente ${contactVia}, ${site.hoursSentence}.`,
  },
];
