// Dados da loja num só lugar: trocar e-mail, horário ou texto aqui reflete no
// cabeçalho, rodapé, contato e FAQ. Pendências do cliente ficam marcadas com
// TODO-CLIENTE.

import { portraitsOnSale } from "./quadros";

/** WhatsApp da loja: o número com DDI e DDD (só dígitos) e como ele aparece escrito. */
export type StoreWhatsApp = { number: string; display: string };

export const site = {
  // Nome e logo: AUmor de Patas (o cliente mandou o logo; fica em assets/marca/).
  name: "AUmor de Patas",
  shortName: "AUmor de Patas",
  /** Descrição das coleções da loja (os quadros entram quando estiverem à venda). */
  descriptor: portraitsOnSale ? "Esculturas e quadros" : "Esculturas 3D",
  tagline: portraitsOnSale ? "Seu pet em esculturas e quadros" : "Seu pet em escultura 3D",
  locale: "pt-BR",

  // Sem WhatsApp da loja desde 15/12/2026: o número era o celular pessoal do
  // Alexandre e ele pediu para tirá-lo do site. O contato fica pelo e-mail.
  // Se a loja tiver um WhatsApp da empresa, preencha
  // { number: "55DDNNNNNNNNN", display: "(DD) NNNNN-NNNN" }: os botões de
  // WhatsApp, o número no rodapé e o botão flutuante voltam sozinhos.
  whatsapp: null as StoreWhatsApp | null,
  // Mensagens já escritas na conversa do WhatsApp ou no e-mail, uma por origem do clique.
  contactMessages: {
    escultura: "Olá! Quero fazer uma escultura 3D do meu pet.",
    quadro: "Olá! Quero fazer um quadro personalizado do meu pet.",
    duvida: portraitsOnSale
      ? "Olá! Tenho uma dúvida sobre os quadros e as esculturas do meu pet."
      : "Olá! Tenho uma dúvida sobre a escultura 3D do meu pet.",
  },
  // E-mail da empresa, passado pelo Alexandre em 15/12/2026.
  // Sem endereço no site desde 15/12/2026: o que aparecia era o da Cristal Pet e
  // o Alexandre pediu para tirar. A retirada fica com local combinado
  // (pickupNote em content/frete.ts).
  // TODO-CLIENTE: horário e redes abaixo ainda são os da Cristal Pet Móvel (o
  // site anterior). Trocar pelos da AUmor de Patas.
  email: "aumordepata@gmail.com",

  // NÃO é 24h. Atendimento de segunda a sábado, nestes horários.
  hours: [
    { days: "Segunda a sexta", time: "8h às 17h" },
    { days: "Sábado", time: "8h às 13h" },
  ],
  hoursSentence: "de segunda a sexta, das 8h às 17h, e aos sábados, das 8h às 13h",

  social: {
    instagram: "https://www.instagram.com/cristalpetmovel",
    // TODO-CLIENTE: este link parece ser de perfil pessoal; trocar pela
    // página comercial da AUmor de Patas no Facebook.
    facebook: "https://www.facebook.com/cristal.moraes.1232/",
  },

  // Sem CNPJ nem razão social no site (o "A definir" das políticas saiu em 15/12/2026).
  // TODO-CLIENTE: se a AUmor de Patas tiver um site institucional, o endereço dele
  // para o rodapé apontar.
} as const;

/** Como falar com a loja, para completar frases: "Fale com a gente pelo e-mail …". */
export const contactVia = site.whatsapp ? `pelo WhatsApp ${site.whatsapp.display}` : `pelo e-mail ${site.email}`;

/** Menu principal do cabeçalho (desktop) e do menu do celular. */
export const nav: readonly { label: string; href: string }[] = [
  { label: "Esculturas", href: "/personalizar" },
  ...(portraitsOnSale ? [{ label: "Quadros", href: "/quadros" }] : []),
  { label: "Como funciona", href: "/#como-funciona" },
  { label: "Contato", href: "/contato" },
];

export const legalLinks = [
  { label: "Política de privacidade", href: "/politica-de-privacidade" },
  { label: "Termos de uso", href: "/termos-de-uso" },
  { label: "Trocas e devoluções", href: "/trocas-e-devolucoes" },
  { label: "Entrega e frete", href: "/entrega-e-frete" },
] as const;
