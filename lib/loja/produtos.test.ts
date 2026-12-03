import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { catalog } from "../../content/estatua";
import { priceItem } from "./estimativa";
import { RETIRED_SPEC_NOTE, colorOf, productDetails, retiredColor, sculptureSpec, sculptureSpecText } from "./produtos";

describe("cores à venda = filamentos que o dono tem (02/12/2026)", () => {
  it("à venda: Fóssil, Caramelo, Marrom e Cinza, cada uma com hex e filamento", () => {
    assert.deepEqual(catalog.colors.map((c) => c.label), ["Fóssil", "Caramelo", "Marrom", "Cinza"]);
    for (const color of catalog.colors) {
      assert.match(color.swatch, /^#[0-9a-f]{6}$/, color.id);
      assert.ok(color.filament.length > 3, color.id);
    }
  });

  it("branco e preto saíram da loja, mas continuam conhecidos para o que já existe", () => {
    assert.deepEqual(catalog.retiredColors.map((c) => c.id), ["branco", "preto"]);
    const ids = [...catalog.colors, ...catalog.retiredColors].map((c) => c.id);
    assert.equal(new Set(ids).size, ids.length, "um id não pode estar à venda e fora de linha ao mesmo tempo");
    assert.equal(colorOf("branco")?.label, "Branco");
    assert.equal(colorOf("cafe")?.label, "Marrom");
    assert.equal(colorOf("roxo"), undefined);
  });

  it("os ids antigos não mudam: bege = Fóssil e marrom = Caramelo (prévias e pedidos gravados)", () => {
    assert.equal(colorOf("bege")?.label, "Fóssil");
    assert.equal(colorOf("marrom")?.label, "Caramelo");
  });

  it("escultura antiga em branco: tem preço e nome (carrinho e pedido antigos), mas é marcada como fora de linha", () => {
    const old = { sizeId: "media", poseId: "sentado", colorId: "branco", petName: "Mel" };
    assert.deepEqual(priceItem(old), { ok: true, unitCents: 24000 });
    assert.equal(retiredColor(old)?.label, "Branco");
    assert.equal(retiredColor({ ...old, colorId: "cinza" }), undefined);
    assert.equal(retiredColor({ productType: "quadro", sizeId: "30x40", styleId: "aquarela", frameId: "natural" }), undefined);
    assert.match(productDetails(old), /Média · Sentado · Branco/);
  });

  it("a ficha de produção avisa o dono quando o pedido é numa cor fora de linha", () => {
    const spec = sculptureSpec({ sizeId: "media", poseId: "sentado", colorId: "preto", petName: "Thor" });
    assert.equal(spec.colorLabel, "Preto");
    assert.equal(spec.retired, true);
    assert.ok(sculptureSpecText(spec, "Pedido X").includes(RETIRED_SPEC_NOTE));

    const current = sculptureSpec({ sizeId: "media", poseId: "sentado", colorId: "cafe", petName: "Thor" });
    assert.equal(current.retired, false);
    assert.equal(current.filament, "PLA Premium Marrom (Voolt3D)");
    assert.ok(!sculptureSpecText(current, "Pedido X").includes(RETIRED_SPEC_NOTE));
  });
});
