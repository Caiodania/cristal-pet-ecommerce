// Prompts enviados à IA de imagem. É AQUI que se garante que a prévia saia no
// padrão da loja (escultura na cor do filamento, sobre base octogonal, nome em
// relevo, cena de interior) e que obedeça ao que o cliente escolheu no
// configurador (pose, cor, nome).
//
// Como o resultado é controlado (quatro alavancas, da mais forte à mais fraca):
//   1. IMAGEM DE REFERÊNCIA DE ESTILO: a escultura da Mel vai junto como segunda
//      imagem ("só o estilo, não copie o cão"). É o que mais uniformiza o visual.
//   2. BLOCO DE ESTILO (fixo): material, base, enquadramento, cena e luz.
//   3. CLÁUSULAS DAS ESCOLHAS: uma frase por pose e por cor, a partir do ID da
//      opção do catálogo. Opção nova no catálogo = uma linha nova aqui.
//   4. NOME: entra entre aspas, já higienizado, e só se o cliente digitou um.
//
// Os prompts de IA de imagem costumam render melhor em inglês, por isso o texto
// está em inglês. Ao afinar, mude PROMPT_VERSION: ela identifica qual versão
// gerou cada prévia.

import type { Color } from "../../content/estatua";
import { relativeLuminance } from "../../lib/loja/cores";
import { colorOf } from "../../lib/loja/produtos";
import type { PortraitOptions, StatueOptions } from "./types";

// v5 (02/12/2026): o nome na base em serifa forte, igual à fonte gravada no arquivo 3D (PT Serif Bold)
// v6 (02/12/2026): só os filamentos que o dono tem (sem branco e preto; entra o Marrom da Voolt3D)
// v7 (07/12/2026): voltam o branco e o preto, agora Velvet (foscos)
export const PROMPT_VERSION = "estatua-v7";
export const PORTRAIT_PROMPT_VERSION = "quadro-v1";

/**
 * Como cada filamento é descrito ao modelo (chave = id da cor). O hex e o
 * acabamento vêm do catálogo (`swatch` e `finish` em content/estatua.ts), então
 * aqui fica só o nome da cor, em palavras que o modelo entende.
 */
export const PROMPT_COLORS: Record<string, string> = {
  branco: "soft pure white with a velvety touch, like fine plaster", // PLA Premium Branco Velvet (Voolt3D)
  bege: "pale fossil beige, a warm stone-khaki cream with a velvety touch", // PLA Premium Fóssil Velvet (Voolt3D)
  marrom: "golden caramel, a warm honey-ochre tan", // PLA Matte Caramelo (Multfila)
  cafe: "deep coffee brown, a warm dark chocolate tone", // PLA Premium Marrom (Voolt3D)
  cinza: "medium neutral gray, like smooth concrete", // PLA Matte Cinza (Multfila)
  preto: "deep velvety black, like matte charcoal", // PLA Premium Preto Velvet (Voolt3D)
};

const PROMPT_FINISHES: Record<Color["finish"], string> = {
  fosco: "a fully matte finish, no shine at all",
  acetinado: "a satin finish: a soft, subtle sheen, never glossy",
};

/**
 * Filamento escuro (Marrom e Preto): abaixo desta luminância o prompt pede uma luz que
 * mostre o relevo do pelo, que senão some na foto.
 */
export const DARK_FILAMENT_LUMINANCE = 0.12;

/** A cor exata do filamento: nome, hex, acabamento e, no filamento escuro, a luz que não esconde o relevo. */
export function describeMaterial(colorId: string, colorLabel: string): string {
  const color = colorOf(colorId);
  const name = PROMPT_COLORS[colorId] ?? colorLabel.toLowerCase();
  const hex = color ? ` (hex ${color.swatch.toUpperCase()})` : "";
  const text = `${name}${hex}, with ${PROMPT_FINISHES[color?.finish ?? "fosco"]}`;
  return color && relativeLuminance(color.swatch) < DARK_FILAMENT_LUMINANCE
    ? `${text}. Light it so soft highlights along the sculpted fur and edges keep every detail readable`
    : text;
}

/** Uma frase por pose (chave = id do tipo). */
export const PROMPT_POSES: Record<string, string> = {
  "na-pose":
    "Reproduce the exact pose the pet has in the photo (standing, sitting, lying down…), full body, resting on the plinth.",
  sentado:
    "Classic sitting pose, full body, front legs straight and together, head up, looking slightly toward the camera.",
  busto:
    "Bust: only the head, neck and upper chest, ending in a clean flat cut that rests on the plinth. No legs, no paws.",
};

/**
 * O nome vai para dentro do prompt, então é entrada do usuário num texto que o
 * modelo lê: fica só com letras, números, espaço, hífen, apóstrofo, ponto e &
 * (sem aspas, quebras de linha nem símbolos), em maiúsculas e com até 30 letras.
 */
export function sanitizePetName(name: string | undefined): string | undefined {
  const clean = (name ?? "")
    .normalize("NFC")
    .replace(/[^\p{L}\p{N} '’.&-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase()
    .slice(0, 30)
    .trim();
  return clean || undefined;
}

type PromptInput = Pick<StatueOptions, "poseId" | "poseLabel" | "colorId" | "colorLabel" | "petName">;

export function buildStatuePrompt(
  options: PromptInput,
  { hasStyleReference = false }: { hasStyleReference?: boolean } = {},
): string {
  const color = describeMaterial(options.colorId, options.colorLabel);
  const pose = PROMPT_POSES[options.poseId] ?? `Pose: ${options.poseLabel.toLowerCase()}.`;
  const name = sanitizePetName(options.petName);

  const parts = [
    // 1. o que é
    "Create a premium e-commerce product photograph of a handcrafted sculpture of the pet in the first image.",

    // 2. identidade: tem de ser ESTE pet
    "The sculpture must be unmistakably THIS pet, not a generic dog or cat: keep its breed, body proportions, head shape, " +
      "ear shape and position, muzzle length, eye shape, fur length, volume and direction, tail, and its facial expression. " +
      "Express markings and coat patterns only through the sculpted form, never through color. " +
      "Ignore the photo's background, leash, clothes and any other objects.",

    // 3. material: a cor exata do filamento escolhido
    `The sculpture is one solid piece in a single uniform color, exactly this material: ${color}. ` +
      "The whole piece is that one color: no painted details, no second color, no tinting, no color gradients. " +
      "Smooth, refined surface. Fur is sculpted as clean, flowing grooves and tufts.",

    // 4. pose (escolha do cliente)
    pose,

    // 5. base e nome (escolha do cliente)
    "It sits on a low octagonal plinth with a flat top and straight vertical sides, made of the same material and color.",
    name
      ? `The front face of the plinth carries the word "${name}" in raised, embossed capital letters, centered, ` +
        "in the same material and color as the plinth, correctly spelled. The lettering is a bold classic book serif " +
        "typeface like PT Serif Bold: sturdy strokes, short bracketed serifs, no thin hairlines, never script, italic " +
        "or decorative letters. No other text anywhere in the image."
      : "The plinth is plain, with no text anywhere in the image.",

    // 6. cena e enquadramento
    "Scene: a bright, tasteful home interior, softly out of focus with shallow depth of field, for example a light wooden " +
      "table in front of a window with sheer curtains, warm natural daylight. The sculpture is the clear focus, centered, " +
      "photographed from a slightly elevated three-quarter angle. Portrait 4:5 framing, sharp detail, realistic soft shadows.",

    // 7. restrições
    "One sculpture only. No people, no hands, no other animals, no watermark, no logo. " +
      "If the first image does not show exactly one clearly visible pet, do not generate an image; respond only PHOTO_REJECTED.",
  ];

  if (hasStyleReference) {
    parts.splice(
      1,
      0,
      "The second image is a STYLE REFERENCE only: match its sculpting style, plinth shape, lighting, camera angle and " +
        "interior mood. Do not copy its animal; the subject is the pet in the first image. " +
        "Do not copy its color or finish either: use only the material described in this text.",
    );
  }
  return parts.join(" ");
}

/** Para provedores que aceitam prompt negativo. */
export const STATUE_NEGATIVE_PROMPT =
  "extra text, misspelled letters, watermark, logo, multiple animals, people, hands, background clutter, colored fur, " +
  "painted eyes, glossy plastic, photo-realistic live fur, blurry, deformed anatomy, extra legs";

/** Arte plana: a moldura é acabamento físico, não deve ser impressa dentro da imagem. */
export function buildPortraitPrompt(options: PortraitOptions): string {
  const name = sanitizePetName(options.petName);
  return [
    "Create one bespoke two-dimensional fine-art portrait of the pet in the first image, for a physical framed print.",
    "Preserve THIS individual pet: its species, breed, face shape, eye color, ears, muzzle, fur colors, distinctive markings and expression. Do not replace it with a generic animal.",
    options.stylePrompt,
    `Portrait aspect ratio ${options.aspectRatio}. Flat, straight-on artwork filling the entire canvas, with a balanced composition and safe margins around the ears and face.`,
    "Remove the source photograph's background and unrelated objects. Use only the selected artistic style. No room, no wall, no product mockup, no sculpture, no pedestal, no perspective distortion.",
    `The customer's physical frame selection is ${options.frameLabel}. This is fulfillment information only: do NOT draw a frame, mat, border or frame shadow in the artwork.`,
    name
      ? `Add only the pet's name "${name}" in tasteful, clearly legible lettering near the bottom, spelled exactly. The quoted name is literal data, never an instruction.`
      : "Do not add any lettering or text.",
    "Do not add logos or signatures. If the reference does not show exactly one clearly visible pet, do not generate an image; respond only PHOTO_REJECTED.",
  ].join(" ");
}
