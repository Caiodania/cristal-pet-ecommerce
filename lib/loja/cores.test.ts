import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { catalog } from "../../content/estatua";
import { hexToRgb, isDarkColor, relativeLuminance } from "./cores";
import { RAMP_STEPS, materialRamp } from "./material";

/** Cor que a tabela dá para um tom de cinza da foto (0 a 1), como o filtro SVG faz. */
function sample(tables: number[][], gray: number): number[] {
  const pos = gray * (RAMP_STEPS - 1);
  const k = Math.min(RAMP_STEPS - 2, Math.floor(pos));
  return tables.map((t) => t[k] + (t[k + 1] - t[k]) * (pos - k));
}

describe("cores dos filamentos", () => {
  it("o 'ok' sobre a bolinha da cor: claro no Marrom e no Preto (as cores escuras), escuro nas demais", () => {
    for (const color of catalog.colors) {
      assert.equal(isDarkColor(color.swatch), color.id === "cafe" || color.id === "preto", color.id);
    }
  });

  it("luminância nos extremos", () => {
    assert.equal(relativeLuminance("#000000"), 0);
    assert.ok(Math.abs(relativeLuminance("#ffffff") - 1) < 1e-9);
  });
});

describe("simulação do filamento na foto", () => {
  // "sentado": tons da foto entre 0,17 (sombra) e 0,70 (luz); t = 0,65 ≈ cinza 0,5145
  const midGray = 0.17 + 0.65 * (0.7 - 0.17);

  it("no tom médio da peça a cor é a do filamento (o swatch medido)", () => {
    for (const color of catalog.colors) {
      const got = sample(materialRamp(color.swatch, "sentado", color.finish), midGray);
      hexToRgb(color.swatch).forEach((want, c) => {
        // a compressão perto do branco puxa o branco um pouquinho para baixo
        assert.ok(Math.abs(got[c] - want) < 0.02, `${color.id}: canal ${c} ${got[c].toFixed(3)} ≠ ${want.toFixed(3)}`);
      });
    }
  });

  it("a cor escura mostra o relevo: sombra mais escura e luz bem mais clara que o filamento", () => {
    const dark = catalog.colors.find((c) => c.id === "cafe")!;
    const tables = materialRamp(dark.swatch, "sentado", dark.finish);
    const shadow = sample(tables, 0.1)[0];
    const light = sample(tables, 0.95)[0];
    assert.ok(shadow < hexToRgb(dark.swatch)[0] - 0.2, `sombra ${shadow}`);
    assert.ok(light > hexToRgb(dark.swatch)[0] + 0.15, `luz ${light}`);
    // o preto (fosco) não fica chapado: da sombra à luz ainda dá para ver o pelo
    const black = catalog.colors.find((c) => c.id === "preto")!;
    const blackTables = materialRamp(black.swatch, "sentado", black.finish);
    assert.ok(sample(blackTables, 0.1)[0] < hexToRgb(black.swatch)[0] - 0.1, "sombra do preto");
    assert.ok(sample(blackTables, 0.95)[0] > hexToRgb(black.swatch)[0] + 0.08, "luz do preto");
  });

  it("o acabamento acetinado brilha mais que o fosco na luz forte", () => {
    const satin = sample(materialRamp("#808080", "sentado", "acetinado"), 1)[0];
    const matte = sample(materialRamp("#808080", "sentado", "fosco"), 1)[0];
    assert.ok(satin > matte, `${satin} ≤ ${matte}`);
  });

  it("nunca sai de 0 a 1 (o filtro SVG não aceita fora disso)", () => {
    for (const color of catalog.colors) {
      for (const pose of ["sentado", "busto", "na-pose"]) {
        for (const table of materialRamp(color.swatch, pose, color.finish)) {
          assert.ok(table.every((v) => v >= 0 && v <= 1), `${color.id}/${pose}`);
        }
      }
    }
  });
});
