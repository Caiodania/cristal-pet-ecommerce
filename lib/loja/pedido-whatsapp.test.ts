import assert from "node:assert/strict";
import test from "node:test";
import { fallbackMessage, orderMessage } from "./pedido-whatsapp";
import type { ItemConfig } from "./tipos";

const items: ItemConfig[] = [
  { sizeId: "media", poseId: "sentado", colorId: "branco", petName: "Mel" },
  { productType: "quadro", sizeId: "30x40", styleId: "aquarela", frameId: "natural", petName: "Luna" },
];

test("mensagem de pedido misto identifica cada produto, suas opções e uma unidade por item", () => {
  const message = orderMessage({ code: "CP-123ABC", items, estimateCents: null, trackUrl: "https://loja.example/pedido?c=CP-123ABC&t=token" });
  assert.match(message, /Pedido: CP-123ABC/);
  assert.match(message, /1\. 1x Escultura 3D · Média · Sentado · Branco · "Mel"/);
  assert.match(message, /2\. 1x Quadro personalizado · 30 × 40 cm · Aquarela · Moldura madeira natural · "Luna"/);
  assert.doesNotMatch(message, /2x Quadro/);
  assert.match(message, /A combinar/i);
  assert.match(message, /Acompanhar: https:\/\/loja\.example\/pedido/);
});

test("com preço, a mensagem traz o total à vista e as 6 parcelas sem juros", () => {
  const message = orderMessage({ code: "CP-123ABC", items: [items[0]], estimateCents: 24000, trackUrl: "https://loja.example/p" });
  assert.match(message.replace(/\s/g, " "), /Total: R\$ 240,00 à vista ou 6x de R\$ 40,00 sem juros/);
  assert.doesNotMatch(message, /A combinar/i);
});

test("com voucher e promoção, a mensagem mostra o presente de 10 cm e o desconto antes do total", () => {
  const gift: ItemConfig = { sizeId: "mini", poseId: "busto", colorId: "preto", petName: "Toby" };
  const message = orderMessage({
    code: "CP-123ABC",
    items: [items[0], items[0], gift],
    estimateCents: 45600,
    trackUrl: "https://loja.example/p",
    voucherCode: "AUMOR-ABCD2345",
    discountCents: 2400,
  }).replace(/\s/g, " ");
  assert.match(message, /3\. 1x Escultura 3D · Mini 10 cm · Busto · Preto · "Toby" \(presente do voucher\)/);
  assert.match(message, /Voucher AUMOR-ABCD2345: escultura de 10 cm de presente/);
  assert.match(message, /Desconto da 2ª escultura: − R\$ 24,00/);
  assert.match(message, /Total: R\$ 456,00/);
});

test("pedido só com a escultura do voucher: nada a pagar, a conversa é para combinar a entrega", () => {
  const gift: ItemConfig = { sizeId: "mini", poseId: "sentado", colorId: "branco", petName: "Mel" };
  const message = orderMessage({
    code: "CP-123ABC",
    items: [gift],
    estimateCents: 0,
    trackUrl: "https://loja.example/p",
    voucherCode: "AUMOR-ABCD2345",
  });
  assert.match(message, /escultura de presente \(voucher\)\. Quero combinar a entrega/);
  assert.match(message, /Total: grátis \(voucher\)/);
  assert.doesNotMatch(message, /R\$ 0,00/);
});

test("plano B leva o código do voucher para o dono conferir", () => {
  const message = fallbackMessage([{ sizeId: "mini", poseId: "sentado", colorId: "branco", petName: "Mel" }], "AUMOR-ABCD2345");
  assert.match(message, /Mini 10 cm · Sentado · Branco · "Mel" \(presente do voucher\)/);
  assert.match(message, /Tenho o voucher AUMOR-ABCD2345/);
});

test("mensagem alternativa mantém especificações dos quadros e informa que não há pedido registrado", () => {
  const message = fallbackMessage([items[1]]);
  assert.match(message, /não conseguiu registrar o pedido/);
  assert.match(message, /Quadro personalizado · 30 × 40 cm · Aquarela · Moldura madeira natural/);
  assert.doesNotMatch(message, /escultura 3D/i);
});

test("pago pelo site: a mensagem diz que já pagou (valor e forma) e pede para combinar a entrega", () => {
  const message = orderMessage({
    code: "CP-123ABC",
    items: [items[0]],
    estimateCents: 24000,
    trackUrl: "https://loja.example/p",
    paid: { cents: 24000, method: "pix" },
  });
  assert.match(message, /^Olá! Fiz e paguei um pedido/);
  assert.match(message, /combinar a entrega/);
  assert.match(message.replace(/\s/g, " "), /Pago no site: R\$ 240,00 \(Mercado Pago, Pix\)/);
  assert.doesNotMatch(message, /à vista ou/);
});
