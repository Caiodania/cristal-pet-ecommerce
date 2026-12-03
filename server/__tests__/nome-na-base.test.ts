import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { nameMarkOf, stlPathOf } from "../services/model";
import { MIN_LETTER_MM, engraveName, findPlinth, printableName, sculptureTriangles, withoutName } from "../stl/nome-na-base";

// ───────── STL de teste: base octogonal (como a do Meshy) + um "pet" esférico ─────────

type V3 = [number, number, number];
type Tri = [V3, V3, V3];

function stlOf(tris: Tri[], header = "teste"): Uint8Array {
  const out = new Uint8Array(84 + tris.length * 50);
  const view = new DataView(out.buffer);
  out.set(new TextEncoder().encode(header));
  view.setUint32(80, tris.length, true);
  tris.forEach((tri, t) => tri.forEach((p, k) => p.forEach((x, a) => view.setFloat32(84 + t * 50 + 12 + k * 12 + a * 4, x, true))));
  return out;
}

function sphere(radius: number, cz: number): Tri[] {
  const tris: Tri[] = [];
  const pt = (i: number, j: number): V3 => {
    const th = (i / 12) * Math.PI, ph = (j / 24) * Math.PI * 2;
    return [radius * Math.sin(th) * Math.cos(ph), radius * Math.sin(th) * Math.sin(ph), cz + radius * Math.cos(th)];
  };
  for (let i = 0; i < 12; i++) {
    for (let j = 0; j < 24; j++) {
      if (i > 0) tris.push([pt(i, j), pt(i + 1, j + 1), pt(i, j + 1)]);
      if (i < 11) tris.push([pt(i, j), pt(i + 1, j), pt(i + 1, j + 1)]);
    }
  }
  return tris;
}

/** Escultura de 100 mm: base octogonal de `2a` × `2a·depth` e 12 mm de altura, pet olhando para -Y. */
function sculpture({ a = 32, depth = 1 } = {}): Uint8Array {
  const c = 10, h = 12, b = a * depth;
  const ring: [number, number][] = [[-a + c, -b], [a - c, -b], [a, -b + c], [a, b - c], [a - c, b], [-a + c, b], [-a, b - c], [-a, -b + c]];
  const tris: Tri[] = [];
  ring.forEach(([x0, y0], i) => {
    const [x1, y1] = ring[(i + 1) % ring.length];
    const p0: V3 = [x0, y0, 0], p1: V3 = [x1, y1, 0], q0: V3 = [x0, y0, h], q1: V3 = [x1, y1, h];
    tris.push([p0, p1, q1], [p0, q1, q0], [[0, 0, 0], p1, p0], [[0, 0, h], q0, q1]);
  });
  return stlOf([...tris, ...sphere(26, h + 25), ...sphere(17, h + 70)]);
}

/** Os triângulos de `from` em diante, como listas de vértices. */
function triangles(stl: Uint8Array, from = 0): Tri[] {
  const view = new DataView(stl.buffer, stl.byteOffset, stl.byteLength);
  const count = view.getUint32(80, true);
  const out: Tri[] = [];
  for (let t = from; t < count; t++) {
    const p = (k: number): V3 => [0, 1, 2].map((a) => view.getFloat32(84 + t * 50 + 12 + k * 12 + a * 4, true)) as V3;
    out.push([p(0), p(1), p(2)]);
  }
  return out;
}

const header = (stl: Uint8Array) => new TextDecoder("latin1").decode(stl.subarray(0, 80)).replace(/\0+$/, "");

/** As letras gravadas (os triângulos depois da escultura). */
const letters = (stl: Uint8Array) => triangles(stl, sculptureTriangles(stl));

/** Malha fechada: cada aresta percorrida num sentido tem a volta no outro (sem buracos, sem sobra). */
function isClosed(tris: Tri[]): boolean {
  const edges = new Map<string, number>();
  const key = (p: V3, q: V3) => `${p.join(",")}>${q.join(",")}`;
  for (const [a, b, c] of tris) {
    for (const [p, q] of [[a, b], [b, c], [c, a]] as const) edges.set(key(p, q), (edges.get(key(p, q)) ?? 0) + 1);
  }
  for (const [k, n] of edges) {
    const [p, q] = k.split(">");
    if (edges.get(`${q}>${p}`) !== n) return false;
  }
  return true;
}

const points = (tris: Tri[]) => tris.flat();
const range = (xs: number[]) => [Math.min(...xs), Math.max(...xs)];

describe("nome gravado na base do arquivo 3D", () => {
  const base = sculpture();
  const count = sculptureTriangles(base);

  it("acha a base octogonal: o topo e as 8 faces retas", () => {
    const plinth = findPlinth(base);
    assert.ok(plinth);
    assert.ok(Math.abs(plinth.top - 12) < 0.3);
    assert.equal(plinth.faces.length, 8);
    for (const f of plinth.faces) assert.ok(f.rough < 0.01);
  });

  it("grava na frente: letras fechadas, dentro da face, em relevo, e o cabeçalho marca onde a escultura termina", () => {
    const res = engraveName(base, "THOR", "frente");
    assert.ok(res.ok);
    assert.equal(res.side, "frente");
    assert.equal(res.text, "THOR");
    assert.ok(res.letterMm >= 5 && res.letterMm <= 16, `letra de ${res.letterMm} mm`);
    assert.match(header(res.stl), /escultura=(\d+)/);
    assert.equal(sculptureTriangles(res.stl), count);

    const added = letters(res.stl);
    assert.ok(added.length > 100);
    assert.ok(isClosed(added), "a malha das letras tem buraco");
    // a face da frente fica em y = -32, de x = -22 a 22 e z = 0 a 12
    const [xMin, xMax] = range(points(added).map((p) => p[0]));
    const [yMin, yMax] = range(points(added).map((p) => p[1]));
    const [zMin, zMax] = range(points(added).map((p) => p[2]));
    assert.ok(xMin >= -22 && xMax <= 22, `x de ${xMin} a ${xMax}`);
    assert.ok(zMin >= 0 && zMax <= 12, `z de ${zMin} a ${zMax}`);
    assert.ok(yMin < -32.6 && yMin > -33.5, `sobressai até y = ${yMin}`);
    assert.ok(yMax > -32 && yMax < -30.5, `entra na base até y = ${yMax}`);
    // centralizado na face
    assert.ok(Math.abs(xMin + xMax) < 1.5);
  });

  it("a escrita sai na ordem certa para quem olha a face (não espelhada)", () => {
    // o "L" tem a haste do lado esquerdo e o pé indo para a direita: a parte de
    // cima (haste e serifa) fica à esquerda do meio da letra
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const check = (side: "frente" | "lateral-esq", along: (p: V3) => number) => {
      const res = engraveName(base, "L", side);
      assert.ok(res.ok);
      const pts = points(letters(res.stl));
      const zs = range(pts.map((p) => p[2]));
      const middle = (zs[0] + zs[1]) / 2;
      const all = range(pts.map(along));
      const top = mean(pts.filter((p) => p[2] > middle + 1).map(along));
      assert.ok(top < (all[0] + all[1]) / 2 - 0.5, `${side}: a haste do L não está à esquerda`);
    };
    check("frente", (p) => p[0]); // olhando a frente (de -Y), a direita é +X
    check("lateral-esq", (p) => p[1]); // olhando de +X, a direita é +Y (a cabeça, em -Y, à esquerda)
  });

  it("cada lado grava na face certa", () => {
    const where = { frente: [1, -1], tras: [1, 1], "lateral-esq": [0, 1], "lateral-dir": [0, -1] } as const;
    for (const [side, [axis, sign]] of Object.entries(where)) {
      const res = engraveName(base, "MEL", side as keyof typeof where);
      assert.ok(res.ok, side);
      for (const p of points(letters(res.stl))) assert.ok(p[axis] * sign > 30, `${side}: ponto fora da face`);
    }
  });

  it("no automático: frente; numa base comprida (pet em pé, de perfil), a lateral", () => {
    const square = engraveName(base, "THOR", "auto");
    assert.ok(square.ok);
    assert.equal(square.side, "frente");
    const long = engraveName(sculpture({ a: 24, depth: 1.8 }), "THOR", "auto");
    assert.ok(long.ok);
    assert.equal(long.side, "lateral-esq");
  });

  it("trocar de lado ou tirar o nome não acumula letras: volta sempre à escultura original", () => {
    const first = engraveName(base, "THOR", "frente");
    assert.ok(first.ok);
    const moved = engraveName(first.stl, "THOR", "tras");
    assert.ok(moved.ok);
    assert.equal(sculptureTriangles(moved.stl), count);
    assert.equal(letters(moved.stl).length, letters(first.stl).length);
    const plain = withoutName(moved.stl);
    assert.deepEqual(plain.subarray(80), base.subarray(80));
    assert.equal(withoutName(base).byteLength, base.byteLength);
  });

  it("nome com espaço e comprido vai em duas linhas; sem espaço e longo demais, não grava", () => {
    const two = engraveName(base, "BOLINHA DE NEVE", "frente");
    assert.ok(two.ok);
    assert.equal(two.lines, 2);
    assert.ok(two.letterMm >= MIN_LETTER_MM);
    assert.ok(isClosed(letters(two.stl)));

    const long = engraveName(base, "A".repeat(30), "frente");
    assert.equal(long.ok, false);
    assert.equal(!long.ok && long.reason, "too_long");
    assert.equal(sculptureTriangles(long.stl), count);
    assert.equal(triangles(long.stl).length, count);
  });

  it("acentos ficam; letra que a fonte não tem vira a sem acento; emoji sai", () => {
    assert.deepEqual(printableName("João Ção"), { text: "JOÃO ÇÃO", dropped: [] });
    assert.deepEqual(printableName("Ğül"), { text: "GÜL", dropped: [] });
    assert.deepEqual(printableName("Luna 🐶"), { text: "LUNA", dropped: ["🐶"] });
    const res = engraveName(base, "JOÃO", "frente");
    assert.ok(res.ok);
    assert.equal(res.text, "JOÃO");
    // o til não pode sair da face
    for (const p of points(letters(res.stl))) assert.ok(p[2] <= 12);
    const none = engraveName(base, "🐶", "frente");
    assert.equal(!none.ok && none.reason, "no_letters");
  });

  it("sem base reta (ou arquivo estranho): devolve o arquivo sem mexer e o motivo", () => {
    const blob = stlOf(sphere(40, 40));
    const res = engraveName(blob, "THOR", "auto");
    assert.equal(res.ok, false);
    assert.equal(!res.ok && res.reason, "no_base");
    assert.equal(triangles(res.stl).length, triangles(blob).length);
    assert.throws(() => engraveName(new Uint8Array(40), "THOR", "auto"), /stl_invalid/);
  });

  it("cabeçalho que começaria com \"solid\" é trocado (o fatiador leria como STL de texto)", () => {
    const tricky = stlOf(triangles(base), "solid meshy");
    const res = engraveName(tricky, "THOR", "frente");
    assert.ok(res.ok);
    assert.ok(!/^\s*solid/i.test(header(res.stl)));
    assert.match(header(res.stl), /escultura=\d+/);
  });
});

describe("onde o nome ficou, guardado no caminho do arquivo", () => {
  it("ida e volta", () => {
    assert.equal(stlPathOf("abc"), "models/abc.stl");
    assert.equal(nameMarkOf("models/abc.stl"), undefined);
    for (const mark of [
      { kind: "gravado", side: "lateral-esq", letterMm: 5.9 },
      { kind: "gravado", side: "frente", letterMm: 14 },
      { kind: "manual", problem: "too_long" },
      { kind: "nenhum" },
    ] as const) {
      assert.deepEqual(nameMarkOf(stlPathOf("abc", mark)), mark);
    }
    assert.equal(stlPathOf("abc", { kind: "gravado", side: "tras", letterMm: 7.06 }), "models/abc.n-tras-71.stl");
    // caminho estranho não vira marca
    assert.equal(nameMarkOf("models/abc.n-manual-inventado.stl"), undefined);
    assert.equal(nameMarkOf("models/abc.n-diagonal-50.stl"), undefined);
    assert.equal(nameMarkOf(undefined), undefined);
  });
});
