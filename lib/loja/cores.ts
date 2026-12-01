// Contas de cor usadas pelo site e pelo servidor (simulação do filamento na
// foto, contraste do "ok" sobre a bolinha da cor, texto da IA). Só imports
// relativos e nenhuma API de navegador: o servidor também importa este arquivo.

/** "#rrggbb" → [r, g, b] de 0 a 1 (sRGB, como na tela). */
export function hexToRgb(hex: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16) / 255);
  return [r, g, b];
}

/** sRGB (tela) → luz linear, onde dá para somar e multiplicar luz de verdade. */
export const toLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** Luz linear → sRGB (tela). */
export const toSrgb = (c: number): number => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

/** Luminância relativa (WCAG): 0 = preto, 1 = branco. */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map(toLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Ícone ou texto por cima da cor: claro sobre cor escura, escuro sobre cor clara (o de maior contraste). */
export function isDarkColor(hex: string): boolean {
  const l = relativeLuminance(hex);
  return 1.05 / (l + 0.05) > (l + 0.05) / 0.05;
}
