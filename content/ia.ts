// Como a inteligência artificial (IA) entra na escultura: os mesmos textos no
// configurador (antes da foto e na prévia), no carrinho (o aceite), no FAQ e nos
// termos de uso. O cliente precisa saber disso ANTES de pagar: a escultura é uma
// interpretação artística, não uma cópia exata do pet.
//
// Só diga aqui o que é verdade no processo: a prévia sai do Gemini (imagem), o
// modelo 3D sai do Meshy a partir da prévia, a peça é impressa em PLA de uma cor
// só (o filamento escolhido) e o nome é gravado na base pela loja.

/** O aviso curto (antes de enviar a foto e no rodapé da prévia). */
export const aiShortNotice =
  "A prévia é criada por inteligência artificial a partir da sua foto. É uma interpretação artística do seu pet, não uma cópia exata.";

/** O que pode ser diferente do pet real ou da prévia (lista curta, para a tela da prévia). */
export const aiDifferences = [
  "Detalhes do pelo, manchas e marquinhas podem sair simplificados ou um pouco diferentes.",
  "O lado que a foto não mostra é imaginado pela IA.",
  "A escultura sai numa cor só, a do filamento escolhido: ela não é pintada com as cores do seu pet.",
  "Na peça impressa aparecem as linhas finas das camadas da impressão 3D, e a cor pode variar um pouco da tela.",
  "Detalhes muito finos ficam mais simples nas peças menores.",
] as const;

/** O aceite no carrinho (obrigatório para enviar o pedido). */
export const aiAcknowledgement =
  "Entendi que a escultura é uma interpretação artística feita com inteligência artificial a partir da foto: ela segue a prévia que aprovei, mas não é uma cópia exata do meu pet.";

/** A seção dos termos de uso que explica tudo (o "Saiba mais" leva para cá). */
export const aiTermsHref = "/termos-de-uso#ia";
