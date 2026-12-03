import assert from "node:assert/strict";
import test from "node:test";
import { frete } from "../../content/frete";
import { shippingFor, shippingZone, shippingZones } from "./frete";

const price = (id: string) => shippingZones().find((z) => z.id === id)!.priceCents;

test("cada CEP cai na faixa da sua região", () => {
  const cases: [string, string][] = [
    ["13330-000", "local"], // Indaiatuba
    ["13349-999", "local"],
    ["13350-000", "sp"], // a cidade vizinha já é o estado
    ["13010-000", "sp"], // Campinas
    ["01310-100", "sp"], // São Paulo, capital
    ["19999-999", "sp"],
    ["20040-002", "sul-sudeste"], // Rio de Janeiro
    ["29010-000", "sul-sudeste"], // Vitória
    ["30130-000", "sul-sudeste"], // Belo Horizonte
    ["80010-000", "sul-sudeste"], // Curitiba
    ["88010-000", "sul-sudeste"], // Florianópolis
    ["90010-000", "sul-sudeste"], // Porto Alegre
    ["70040-000", "brasil"], // Brasília
    ["40010-000", "brasil"], // Salvador
    ["69005-000", "brasil"], // Manaus
  ];
  for (const [cep, zone] of cases) assert.equal(shippingZone(cep)?.id, zone, cep);
});

test("CEP incompleto não tem frete ainda; com ou sem traço dá o mesmo", () => {
  assert.equal(shippingZone("1333"), null);
  assert.equal(shippingZone("13330-00"), null);
  assert.equal(shippingZone("133300000"), null);
  assert.deepEqual(shippingZone("13330000"), shippingZone("13330-000"));
});

test("o frete do pedido: entrega pela tabela; retirada e entrega sem CEP, nenhum", () => {
  assert.deepEqual(shippingFor("entrega", "01310-100"), { zoneId: "sp", label: "Estado de São Paulo", cents: price("sp") });
  assert.equal(shippingFor("retirada", "01310-100"), null);
  assert.equal(shippingFor("entrega", undefined), null);
  assert.equal(shippingFor("entrega", "0131"), null);
  assert.equal(shippingFor(undefined, "01310-100"), null);
});

test("a tabela é coerente: valores positivos, faixas válidas e o resto do Brasil por último", () => {
  const zones = shippingZones();
  assert.equal(zones.at(-1)?.id, frete.fallback.id);
  assert.equal(new Set(zones.map((z) => z.id)).size, zones.length, "id repetido");
  for (const zone of zones) {
    assert.ok(Number.isInteger(zone.priceCents) && zone.priceCents > 0, `${zone.id}: valor`);
    for (const [from, to] of zone.ceps) assert.ok(from <= to && from >= 1000000 && to <= 99999999, `${zone.id}: faixa`);
  }
  // a entrega local (mais perto) não pode custar mais que a do estado
  assert.ok(price("local") <= price("sp") && price("sp") <= price("brasil"));
});
