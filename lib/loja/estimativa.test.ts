import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Catalog } from "../../content/estatua";
import { portraitCatalog } from "../../content/quadros";
import { canTransition, ORDER_STATUSES, ORDER_TRANSITIONS } from "./tipos";
import { estimate, formatCents, formatInstallments, priceItem } from "./estimativa";

const priced: Catalog = {
  version: "teste",
  sizes: [
    { id: "p", label: "P", blurb: "", scale: 0.5, cm: 10, priceCents: 10000 },
    { id: "g", label: "G", blurb: "", scale: 1, cm: 20, priceCents: 20000 },
    { id: "sem-preco", label: "?", blurb: "", scale: 1, cm: null, priceCents: null },
  ],
  previousHeights: [],
  poses: [
    { id: "a", label: "A", description: "", priceDeltaCents: 0 },
    { id: "b", label: "B", description: "", priceDeltaCents: 1500 },
    { id: "c", label: "C", description: "", priceDeltaCents: null },
  ],
  colors: [{ id: "x", label: "X", description: "", swatch: "#000000", finish: "fosco", filament: "PLA X" }],
  retiredColors: [{ id: "velha", label: "Velha", description: "", swatch: "#ffffff", finish: "fosco", filament: "PLA V" }],
  legacyVoucherSize: { id: "mini", label: "Mini", cm: 5 },
  voucherDiscountPct: 10,
  secondPieceDiscountPct: null,
  installments: null,
};

const item = (sizeId: string, poseId = "a") => ({ sizeId, poseId, colorId: "x" });

describe("priceItem", () => {
  it("soma o tamanho e o acréscimo do tipo", () => {
    assert.deepEqual(priceItem(item("p", "b"), priced), { ok: true, unitCents: 11500 });
  });

  it("acréscimo 'a definir' (null) conta como zero", () => {
    assert.deepEqual(priceItem(item("g", "c"), priced), { ok: true, unitCents: 20000 });
  });

  it("tamanho sem preço dá null, não zero", () => {
    assert.deepEqual(priceItem(item("sem-preco"), priced), { ok: true, unitCents: null });
  });

  it("recusa opções que não existem", () => {
    assert.equal(priceItem(item("zzz"), priced).ok, false);
    assert.equal(priceItem(item("p", "zzz"), priced).ok, false);
    assert.equal(priceItem({ sizeId: "p", poseId: "a", colorId: "zzz" }, priced).ok, false);
  });

  it("o catálogo da loja: R$ 149 / 199 / 240 por tamanho, o mesmo para qualquer tipo e cor", () => {
    const real = (sizeId: string, poseId: string, colorId = "bege") => priceItem({ sizeId, poseId, colorId });
    assert.deepEqual(real("pequena", "sentado"), { ok: true, unitCents: 14900 });
    assert.deepEqual(real("media", "busto", "cafe"), { ok: true, unitCents: 19900 });
    assert.deepEqual(real("grande", "na-pose", "preto"), { ok: true, unitCents: 24000 });
  });
});

describe("estimate", () => {
  it("soma os itens", () => {
    const result = estimate([item("p"), item("g", "b")], priced);
    assert.deepEqual(result, {
      unitCents: [10000, 21500],
      discountCents: 0,
      voucherDiscountCents: 0,
      discountedIndexes: [],
      totalCents: 31500,
    });
  });

  it("total é null se algum item ainda não tem preço", () => {
    const result = estimate([item("p"), item("sem-preco")], priced);
    assert.equal(result.totalCents, null);
    assert.deepEqual(result.unitCents, [10000, null]);
  });

  it("a oferta da 2ª peça desconta as mais baratas, nunca a mais cara", () => {
    const withOffer = { ...priced, secondPieceDiscountPct: 25 };
    // 2 peças: desconta 25% da mais barata (10000 → 2500)
    assert.equal(estimate([item("g"), item("p")], withOffer).discountCents, 2500);
    assert.equal(estimate([item("g"), item("p")], withOffer).totalCents, 27500);
    // 3 peças: desconta as duas mais baratas
    assert.equal(estimate([item("g"), item("p"), item("p")], withOffer).discountCents, 5000);
    // 1 peça: sem desconto
    assert.equal(estimate([item("g")], withOffer).discountCents, 0);
  });

  it("a loja: leve 2 esculturas e a 2ª sai com 10% (R$ 240 + R$ 149 → R$ 374,10)", () => {
    const real = (sizeId: string) => ({ sizeId, poseId: "sentado", colorId: "bege" });
    const result = estimate([real("grande"), real("pequena")]);
    assert.equal(result.discountCents, 1490);
    assert.deepEqual(result.discountedIndexes, [1]);
    assert.equal(result.totalCents, 24000 + 14900 - 1490);
    // uma escultura só: sem desconto
    assert.equal(estimate([real("media")]).discountCents, 0);
  });

  it("a loja: com 3 esculturas, os 10% valem para todas a partir da 2ª", () => {
    const real = (sizeId: string) => ({ sizeId, poseId: "sentado", colorId: "bege" });
    const result = estimate([real("pequena"), real("grande"), real("media")]);
    assert.deepEqual(result.discountedIndexes.sort(), [0, 2]);
    assert.equal(result.discountCents, 1490 + 1990);
    assert.equal(result.totalCents, 14900 + 24000 + 19900 - 1490 - 1990);
  });

  it("lança erro para item inválido (o servidor valida antes)", () => {
    assert.throws(() => estimate([item("zzz")], priced), /Tamanho inválido/);
    assert.throws(() => estimate([{ sizeId: "p", poseId: "a", colorId: "roxo" }], priced), /Cor inválida/);
    // a cor que saiu da loja ainda tem preço: o carrinho antigo mostra o valor e o aviso
    assert.deepEqual(priceItem({ sizeId: "p", poseId: "a", colorId: "velha" }, priced), { ok: true, unitCents: 10000 });
  });
});

describe("voucher (10% de desconto nas esculturas)", () => {
  const withOffer = { ...priced, secondPieceDiscountPct: 10 };

  it("desconta 10% do valor das esculturas", () => {
    const one = estimate([item("g")], withOffer, undefined, { voucher: true });
    assert.deepEqual(one.unitCents, [20000]);
    assert.equal(one.voucherDiscountCents, 2000);
    assert.equal(one.totalCents, 18000);
    // sem voucher, nada muda
    assert.equal(estimate([item("g")], withOffer).voucherDiscountCents, 0);
  });

  it("vem por cima da promoção da 2ª escultura, no valor que sobra", () => {
    // 20000 + 10000; promoção: 10% de 10000 = 1000; voucher: 10% de 29000 = 2900
    const result = estimate([item("g"), item("p")], withOffer, undefined, { voucher: true });
    assert.equal(result.discountCents, 1000);
    assert.equal(result.voucherDiscountCents, 2900);
    assert.equal(result.totalCents, 30000 - 1000 - 2900);
  });

  it("não desconta quadros", () => {
    const portrait = { productType: "quadro" as const, sizeId: "30x40", styleId: "aquarela", frameId: "natural" };
    const portraits = {
      ...portraitCatalog,
      sizes: portraitCatalog.sizes.map((s) => ({ ...s, priceCents: 8000 })),
      styles: portraitCatalog.styles.map((s) => ({ ...s, priceDeltaCents: 0 })),
      frames: portraitCatalog.frames.map((f) => ({ ...f, priceDeltaCents: 0 })),
    };
    const mixed = estimate([item("p"), portrait], priced, portraits, { voucher: true });
    assert.equal(mixed.voucherDiscountCents, 1000);
    assert.equal(mixed.totalCents, 10000 + 8000 - 1000);
    // só quadro: o voucher não tem o que descontar
    assert.equal(estimate([portrait], priced, portraits, { voucher: true }).voucherDiscountCents, 0);
  });

  it("a loja: Grande + Pequena com voucher (R$ 240 + R$ 149 − 14,90 − 37,41 = R$ 336,69)", () => {
    const real = (sizeId: string) => ({ sizeId, poseId: "sentado", colorId: "bege" });
    const result = estimate([real("grande"), real("pequena")], undefined, undefined, { voucher: true });
    assert.equal(result.discountCents, 1490);
    assert.equal(result.voucherDiscountCents, 3741);
    assert.equal(result.totalCents, 33669);
    // uma Média sozinha: R$ 199 − R$ 19,90 = R$ 179,10
    assert.equal(estimate([real("media")], undefined, undefined, { voucher: true }).totalCents, 17910);
  });

  it("o tamanho Mini (o antigo presente do voucher) não é vendido: não tem preço", () => {
    assert.equal(priceItem(item("mini"), priced).ok, false);
    assert.equal(priceItem({ sizeId: "mini", poseId: "sentado", colorId: "bege" }).ok, false);
  });
});

describe("preços de quadros", () => {
  const portrait = { productType: "quadro" as const, sizeId: "30x40", styleId: "aquarela", frameId: "natural" };
  const portraits = {
    ...portraitCatalog,
    sizes: portraitCatalog.sizes.map((s) => ({ ...s, priceCents: 8000 })),
    styles: portraitCatalog.styles.map((s) => ({ ...s, priceDeltaCents: 1000 })),
    frames: portraitCatalog.frames.map((f) => ({ ...f, priceDeltaCents: 2000 })),
  };

  it("soma arte e moldura, mantendo A combinar enquanto qualquer parte não tiver preço", () => {
    assert.deepEqual(priceItem(portrait), { ok: true, unitCents: null });
    assert.deepEqual(priceItem(portrait, priced, portraits), { ok: true, unitCents: 11000 });
    const unknownFrame = { ...portraits, frames: portraits.frames.map((f) => ({ ...f, priceDeltaCents: null })) };
    assert.deepEqual(priceItem(portrait, priced, unknownFrame), { ok: true, unitCents: null });
  });

  it("a promoção de esculturas não inclui quadros nem usa o quadro como primeira peça", () => {
    const withOffer = { ...priced, secondPieceDiscountPct: 25 };
    const mixed = estimate([item("g"), portrait], withOffer, portraits);
    assert.equal(mixed.discountCents, 0);
    assert.equal(mixed.totalCents, 31000);
    const three = estimate([item("g"), item("p"), portrait], withOffer, portraits);
    assert.equal(three.discountCents, 2500);
    assert.equal(three.totalCents, 38500);
  });
});

describe("formatInstallments", () => {
  it("divide em 6x sem juros e arredonda ao centavo, como o cliente informou", () => {
    const fmt = (cents: number) => formatInstallments(cents)?.replace(/\s/g, " ");
    assert.equal(fmt(19900), "6x de R$ 33,17 sem juros");
    assert.equal(fmt(24000), "6x de R$ 40,00 sem juros");
    assert.equal(fmt(29900), "6x de R$ 49,83 sem juros");
  });

  it("sem preço ou sem parcelamento não mostra parcela", () => {
    assert.equal(formatInstallments(null), null);
    assert.equal(formatInstallments(19900, null), null);
    assert.equal(formatInstallments(19900, 1), null);
    // pedido de graça (os presentes antigos do voucher): sem parcela de R$ 0,00
    assert.equal(formatInstallments(0), null);
  });
});

describe("formatCents", () => {
  it("formata em reais e mostra 'A combinar' sem preço", () => {
    assert.match(formatCents(123456), /R\$\s?1\.234,56/);
    assert.equal(formatCents(null), "A combinar");
  });
});

describe("transições de status do pedido", () => {
  it("fluxo normal, cancelamento e reabertura", () => {
    assert.ok(canTransition("new", "confirmed"));
    assert.ok(canTransition("confirmed", "in_production"));
    assert.ok(canTransition("in_production", "ready"));
    assert.ok(canTransition("ready", "delivered"));
    assert.ok(canTransition("in_production", "canceled"));
    assert.ok(canTransition("canceled", "new"));
  });

  it("não pula etapas nem sai de 'entregue'", () => {
    assert.ok(!canTransition("new", "ready"));
    assert.ok(!canTransition("new", "delivered"));
    assert.ok(!canTransition("delivered", "canceled"));
    assert.ok(!canTransition("confirmed", "new"));
  });

  it("todo status tem entrada na tabela de transições", () => {
    for (const status of ORDER_STATUSES) assert.ok(status in ORDER_TRANSITIONS);
  });
});
