import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { catalog } from "../../content/estatua";
import { priceItem } from "./estimativa";
import { RETIRED_SPEC_NOTE, colorOf, productDetails, retiredColor, sculptureSpec, sculptureSpecText } from "./produtos";

/**
 * Faz de conta que o preto saiu da loja (o dono ficou sem o filamento, como
 * aconteceu de 02/12 a 07/12/2026): o que já existia nele continua existindo.
 */
function whileBlackRetired(work: () => void) {
  const index = catalog.colors.findIndex((c) => c.id === "preto");
  const [black] = catalog.colors.splice(index, 1);
  catalog.retiredColors.push(black);
  try {
    work();
  } finally {
    catalog.retiredColors.splice(catalog.retiredColors.indexOf(black), 1);
    catalog.colors.splice(index, 0, black);
  }
}

describe("cores à venda = filamentos que o dono tem (08/12/2026)", () => {
  it("à venda: Branco, Fóssil, Marrom, Cinza e Preto, cada uma com hex e filamento", () => {
    assert.deepEqual(catalog.colors.map((c) => c.label), ["Branco", "Fóssil", "Marrom", "Cinza", "Preto"]);
    for (const color of catalog.colors) {
      assert.match(color.swatch, /^#[0-9a-f]{6}$/, color.id);
      assert.ok(color.filament.length > 3, color.id);
    }
    assert.equal(colorOf("branco")?.filament, "PLA Premium Branco Velvet (Voolt3D)");
    assert.equal(colorOf("preto")?.filament, "PLA Premium Preto Velvet (Voolt3D)");
  });

  it("o Caramelo saiu da loja (08/12/2026), mas continua conhecido para o que já existe; um id nunca está nas duas listas", () => {
    assert.deepEqual(catalog.retiredColors.map((c) => c.id), ["marrom"]);
    const ids = [...catalog.colors, ...catalog.retiredColors].map((c) => c.id);
    assert.equal(new Set(ids).size, ids.length, "um id não pode estar à venda e fora de linha ao mesmo tempo");
    assert.equal(colorOf("cafe")?.label, "Marrom");
    assert.equal(colorOf("roxo"), undefined);

    const old = { sizeId: "grande", poseId: "na-pose", colorId: "marrom", petName: "Mel" };
    assert.deepEqual(priceItem(old), { ok: true, unitCents: 29900 });
    assert.equal(retiredColor(old)?.label, "Caramelo");
    assert.match(productDetails(old), /Grande · Pose da foto · Caramelo/);
    assert.equal(sculptureSpec(old).retired, true);
  });

  it("os ids antigos não mudam: bege = Fóssil e marrom = Caramelo (prévias e pedidos gravados)", () => {
    assert.equal(colorOf("bege")?.label, "Fóssil");
    assert.equal(colorOf("marrom")?.label, "Caramelo");
  });

  it("escultura antiga numa cor que saiu: tem preço e nome (carrinho e pedido antigos), mas é marcada como fora de linha", () => {
    whileBlackRetired(() => {
      const old = { sizeId: "media", poseId: "sentado", colorId: "preto", petName: "Mel" };
      assert.deepEqual(priceItem(old), { ok: true, unitCents: 24000 });
      assert.equal(retiredColor(old)?.label, "Preto");
      assert.equal(retiredColor({ ...old, colorId: "cinza" }), undefined);
      assert.equal(retiredColor({ productType: "quadro", sizeId: "30x40", styleId: "aquarela", frameId: "natural" }), undefined);
      assert.match(productDetails(old), /Média · Sentado · Preto/);
    });
    // de volta à venda
    assert.equal(retiredColor({ sizeId: "media", poseId: "sentado", colorId: "preto" }), undefined);
  });

  it("a ficha de produção avisa o dono quando o pedido é numa cor fora de linha", () => {
    whileBlackRetired(() => {
      const spec = sculptureSpec({ sizeId: "media", poseId: "sentado", colorId: "preto", petName: "Thor" });
      assert.equal(spec.colorLabel, "Preto");
      assert.equal(spec.retired, true);
      assert.ok(sculptureSpecText(spec, "Pedido X").includes(RETIRED_SPEC_NOTE));
    });

    const current = sculptureSpec({ sizeId: "media", poseId: "sentado", colorId: "cafe", petName: "Thor" });
    assert.equal(current.retired, false);
    assert.equal(current.filament, "PLA Premium Marrom (Voolt3D)");
    assert.ok(!sculptureSpecText(current, "Pedido X").includes(RETIRED_SPEC_NOTE));
  });
});
