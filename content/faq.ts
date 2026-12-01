// Perguntas frequentes da loja. Ficam em dados (e não no componente) porque o
// build também as usa para gerar o FAQPage do Google (etapa de SEO): as
// respostas são texto simples, sem JSX.
//
// Só dizem o que já está decidido. Tamanhos e preços vêm do catálogo
// (content/estatua.ts); prazo e material entram quando o cliente passar
// (TODO-CLIENTE).

import { formatCents } from "../lib/loja/estimativa";
import { catalog, previewsPerAccount } from "./estatua";
import { promo } from "./promocao";
import { site } from "./site";

/** "Pequena (15 cm), R$ 199,00; Média (20 cm), R$ 240,00 e Grande (25 cm), R$ 299,00" */
const sizesAndPrices = catalog.sizes
  .map((s) => `${s.label}${s.cm ? ` (${s.cm} cm)` : ""}, ${formatCents(s.priceCents)}`)
  .join("; ")
  .replace(/; (?=[^;]*$)/, " e ");
const installmentsNote = catalog.installments ? `, à vista ou em até ${catalog.installments}x sem juros` : "";

export type FaqItem = { question: string; answer: string };

export const faq: FaqItem[] = [
  {
    question: "Como funciona o pedido da escultura?",
    answer:
      "Você escolhe as opções, cria uma conta grátis, envia a foto do seu pet e vê a prévia da escultura. Se gostar, adiciona ao carrinho, envia o pedido e paga pelo site (Pix ou cartão, pelo Mercado Pago). A entrega a gente combina com você no WhatsApp.",
  },
  {
    question: "Quanto custa a escultura? Quais são os tamanhos?",
    answer: `O preço depende só do tamanho (o tipo e a cor não mudam o valor): ${sizesAndPrices}${installmentsNote}. O frete é combinado com você pelo WhatsApp.`,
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
      "O voucher vale uma escultura de 10 cm do seu pet, de presente (esse tamanho não é vendido na loja). Crie a escultura normalmente, em qualquer tamanho, e adicione ao carrinho. Antes de enviar o pedido, toque em \"Tenho um voucher\", digite o código e escolha qual escultura sai em 10 cm: o tipo, a cor e o nome continuam os que você escolheu. Cada conta usa o mesmo voucher uma vez.",
  },
  {
    question: "Como devo tirar a foto do meu pet?",
    answer:
      "Use uma foto com um pet só, de preferência de corpo inteiro, com boa iluminação e fundo simples. Quanto mais nítida a foto, mais fiel fica a escultura.",
  },
  {
    question: "A prévia é igual à escultura final?",
    answer:
      "A prévia é uma representação de como a escultura vai ficar. Antes de imprimir, conferimos tudo com você pelo WhatsApp, e o lado do pet que a foto não mostra é estimado.",
  },
  {
    question: "Quem faz a escultura?",
    answer:
      "A escultura é impressa em 3D pela nossa própria equipe, a partir do modelo criado com a foto do seu pet.",
  },
  {
    question: "Como é feito o pagamento?",
    answer:
      "Pelo site, com o Mercado Pago: Pix, cartão de crédito em até 6x ou saldo da conta. Os dados do cartão são digitados na página segura do Mercado Pago: a loja não vê nem guarda esses dados. O frete, se houver entrega, é combinado com você no WhatsApp.",
  },
  {
    question: "E o prazo e a entrega?",
    answer:
      "Depois do pagamento, informamos o prazo de produção e combinamos a entrega com você pelo WhatsApp.",
  },
  {
    question: "Preciso criar conta? Quantas prévias posso gerar?",
    answer: `Você navega pelo site sem conta. Para gerar a prévia, cria uma conta grátis, com e-mail e senha. Cada conta pode gerar até ${previewsPerAccount} prévias sem pagar nada: se não gostar do resultado, gera outra. Precisa de mais? É só falar com a gente pelo WhatsApp. Só pede a escultura quem gostar.`,
  },
  {
    question: "O que acontece com a foto do meu pet?",
    answer:
      "A foto fica ligada à sua conta e é usada apenas para gerar a prévia e a escultura do seu pedido. Os detalhes estão na política de privacidade.",
  },
  {
    question: "Como acompanho o meu pedido?",
    answer: `Em "Meus pedidos", na sua conta, você vê todos os pedidos e o andamento de cada um, em qualquer aparelho. O link que enviamos no WhatsApp também abre o pedido direto. Para falar com a gente: WhatsApp ${site.whatsapp.display}, ${site.hoursSentence}.`,
  },
];
