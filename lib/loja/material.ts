// Simulação do filamento na foto da escultura (vitrine e cartões de cor). A foto
// vira tons de cinza e cada tom é trocado pela cor do filamento com a luz que
// aquele ponto recebe. O SculpturePreview aplica estas tabelas num filtro SVG
// (feComponentTransfer), só dentro da máscara da peça.

import type { Color } from "../../content/estatua";
import { hexToRgb, toLinear, toSrgb } from "./cores";

// Faixas de luminosidade de cada fotografia de tipo. A normalização permite
// simular materiais claros também no busto preto, preservando o relevo.
const tones: Record<string, { shadow: number; highlight: number; gamma?: number }> = {
  "na-pose": { shadow: 0.2, highlight: 0.84 },
  sentado: { shadow: 0.17, highlight: 0.7 },
  busto: { shadow: 0.01, highlight: 0.8, gamma: 0.55 },
};

// Brilho do acabamento: o PLA comum (acetinado) devolve um pouco de luz nas
// partes mais iluminadas; o fosco, quase nada.
const sheen: Record<Color["finish"], number> = { fosco: 0.03, acetinado: 0.11 };

/** Compressão suave perto do branco, para a luz forte não estourar o relevo. */
const softClip = (x: number) => (x <= 0.8 ? x : 0.8 + 0.2 * (1 - Math.exp(-(x - 0.8) / 0.2)));

/** Quantos pontos tem cada tabela (o filtro interpola entre eles). */
export const RAMP_STEPS = 64;

/**
 * Tabelas tom da foto → cor do filamento, uma por canal (R, G, B), de 0 a 1.
 * A conta é em luz linear: a cor do filamento vezes a luz que chega na
 * superfície (sombra funda = 10%, tom médio da peça = a própria cor do
 * filamento, luz forte = 130%), mais o brilho do acabamento. Assim a cor
 * escura continua mostrando o relevo e a clara não estoura.
 */
export function materialRamp(hex: string, poseId: string, finish: Color["finish"]): number[][] {
  const { shadow, highlight, gamma = 1 } = tones[poseId] ?? tones.sentado;
  return hexToRgb(hex)
    .map(toLinear)
    .map((albedo) =>
      Array.from({ length: RAMP_STEPS }, (_, index) => {
        const t = Math.pow(Math.max(0, Math.min(1, (index / (RAMP_STEPS - 1) - shadow) / (highlight - shadow))), gamma);
        const light = t < 0.65 ? 0.1 + 0.9 * (t / 0.65) : 1 + 0.3 * ((t - 0.65) / 0.35);
        const shine = t > 0.75 ? sheen[finish] * ((t - 0.75) / 0.25) ** 2 : 0;
        return toSrgb(softClip(albedo * light + shine));
      }),
    );
}
