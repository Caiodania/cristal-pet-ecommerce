// Grava o nome do pet em relevo na base do arquivo 3D.
//
// Por que existe: o Meshy transforma a imagem da prévia em 3D, mas não reproduz
// letras pequenas. A base sai lisa, sem o nome que o cliente digitou. Então o
// nome é gravado aqui, depois do Meshy: letras de verdade, na grafia exata.
//
// Como funciona (STL binário, em milímetros, Z para cima e base em Z = 0, que é
// como o adaptador do Meshy entrega; o Meshy põe o pet olhando para -Y):
//   1. Acha a base: o topo é a maior área plana virada para cima perto do chão,
//      e as faces laterais são os grupos de triângulos verticais abaixo dele,
//      separados pela direção (a base octogonal tem até 8 faces retas).
//   2. Escolhe a face: a pedida (frente, laterais, trás) ou, no automático, a
//      frente; numa base comprida (pet em pé, de perfil) a lateral.
//   3. Desenha o nome numa grade fina (letras serifadas da PT Serif Bold, como na
//      prévia, com os traços finos engrossados para imprimir bem) e transforma
//      cada ponto da grade numa coluna: a malha
//      das letras sai fechada, sem buracos, entra 1 mm na base e sobressai ~1 mm.
//   4. Acrescenta os triângulos das letras no fim do STL. O cabeçalho guarda
//      quantos triângulos são da escultura (`escultura=N`): trocar o nome de lugar
//      corta o arquivo nesse ponto e grava de novo, sem chamar o Meshy.
//
// Os fatiadores (Bambu Studio, Orca, PrusaSlicer, Cura) juntam sozinhos peças que
// se sobrepõem no mesmo arquivo, então letras e base saem numa peça só.

import type { NameSide } from "../../lib/loja/tipos";
import { LETRAS } from "./letras";

/** Direção para fora de cada lado, no STL do Meshy (pet olhando para -Y). */
const SIDE_DIR: Record<NameSide, [number, number]> = {
  frente: [0, -1],
  tras: [0, 1],
  // olhando a peça deste lado (+X), a cabeça do pet (em -Y) fica à esquerda
  "lateral-esq": [1, 0],
  "lateral-dir": [-1, 0],
};

const HEADER_MARK = /escultura=(\d+)/;
/** Letra menor que isso não fica legível impressa: aí o nome vai para o fatiador. */
export const MIN_LETTER_MM = 3;
const MAX_LETTER_MM = 16;

// ───────── STL ─────────

function triangleCount(stl: Uint8Array): number {
  if (stl.byteLength < 84) throw new Error("stl_invalid");
  const count = new DataView(stl.buffer, stl.byteOffset, stl.byteLength).getUint32(80, true);
  if (count === 0 || stl.byteLength !== 84 + count * 50) throw new Error("stl_invalid");
  return count;
}

function headerText(stl: Uint8Array): string {
  return new TextDecoder("latin1").decode(stl.subarray(0, 80));
}

/** Quantos triângulos são da escultura (o resto, se houver, é o nome gravado). */
export function sculptureTriangles(stl: Uint8Array): number {
  const count = triangleCount(stl);
  const mark = HEADER_MARK.exec(headerText(stl));
  const base = mark ? Number(mark[1]) : count;
  return base > 0 && base <= count ? base : count;
}

/** O STL só com a escultura (tira o nome gravado antes, se houver). */
export function withoutName(stl: Uint8Array): Uint8Array {
  const base = sculptureTriangles(stl);
  const out = new Uint8Array(stl.subarray(0, 84 + base * 50));
  new DataView(out.buffer).setUint32(80, base, true);
  return out;
}

/** Os vértices de todos os triângulos: [x0,y0,z0, x1,y1,z1, x2,y2,z2] por triângulo. */
function vertices(stl: Uint8Array, count: number): Float32Array {
  const view = new DataView(stl.buffer, stl.byteOffset, stl.byteLength);
  const out = new Float32Array(count * 9);
  for (let t = 0; t < count; t++) {
    for (let k = 0; k < 9; k++) out[t * 9 + k] = view.getFloat32(84 + t * 50 + 12 + k * 4, true);
  }
  return out;
}

// ───────── 1. A base ─────────

export type PlinthFace = {
  /** Normal horizontal (para fora). */
  n: [number, number];
  /** Plano da face: n·p = d. */
  d: number;
  /** Extensão ao longo da face (eixo t = (-n.y, n.x)) e na altura. */
  t0: number;
  t1: number;
  z0: number;
  z1: number;
  /** Quanto a face foge de um plano (desvio padrão, mm). */
  rough: number;
};

export type Plinth = { top: number; faces: PlinthFace[] };

export function findPlinth(stl: Uint8Array): Plinth | null {
  const count = sculptureTriangles(stl);
  const v = vertices(stl, count);
  let zMax = -Infinity;
  for (let i = 2; i < v.length; i += 3) zMax = Math.max(zMax, v[i]);
  if (!(zMax > 5)) return null;

  // normal e área de cada triângulo
  const nx = new Float32Array(count), ny = new Float32Array(count), nz = new Float32Array(count), area = new Float32Array(count);
  for (let t = 0; t < count; t++) {
    const o = t * 9;
    const ax = v[o + 3] - v[o], ay = v[o + 4] - v[o + 1], az = v[o + 5] - v[o + 2];
    const bx = v[o + 6] - v[o], by = v[o + 7] - v[o + 1], bz = v[o + 8] - v[o + 2];
    const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx;
    const len = Math.hypot(cx, cy, cz);
    if (len === 0) continue;
    nx[t] = cx / len; ny[t] = cy / len; nz[t] = cz / len; area[t] = len / 2;
  }

  // topo da base: a maior área plana virada para cima no terço de baixo
  const BIN = 0.25;
  const bins = new Map<number, number>();
  for (let t = 0; t < count; t++) {
    if (nz[t] < 0.97) continue;
    const z = (v[t * 9 + 2] + v[t * 9 + 5] + v[t * 9 + 8]) / 3;
    if (z < 1 || z > zMax * 0.4) continue;
    const k = Math.round(z / BIN);
    bins.set(k, (bins.get(k) ?? 0) + area[t]);
  }
  let bestBin = 0, bestArea = 0;
  for (const [k, a] of bins) {
    const around = a + (bins.get(k - 1) ?? 0) + (bins.get(k + 1) ?? 0);
    if (around > bestArea) { bestArea = around; bestBin = k; }
  }
  if (bestArea <= 0) return null;
  const top = bestBin * BIN;

  // faces laterais: triângulos verticais abaixo do topo, agrupados pela direção
  const side: number[] = [];
  const hist = new Float64Array(180); // 2° por faixa
  let sideArea = 0;
  for (let t = 0; t < count; t++) {
    if (Math.abs(nz[t]) > 0.2 || area[t] === 0) continue;
    const o = t * 9;
    // abaixo do topo: a sola das patas fica logo acima dele e não entra; um
    // triângulo grande que vai do chão até a borda do topo (malha simplificada) entra
    const zLow = Math.min(v[o + 2], v[o + 5], v[o + 8]), zHigh = Math.max(v[o + 2], v[o + 5], v[o + 8]);
    if (zHigh > top + 0.3 || (v[o + 2] + v[o + 5] + v[o + 8]) / 3 > top - 0.3 || zLow < -0.3) continue;
    side.push(t);
    const bin = Math.floor(((Math.atan2(ny[t], nx[t]) * 180) / Math.PI + 360) % 360 / 2) % 180;
    hist[bin] += area[t];
    sideArea += area[t];
  }
  if (sideArea === 0) return null;

  const owner = new Int16Array(180).fill(-1);
  const peaks: number[] = [];
  const order = [...hist.keys()].sort((a, b) => hist[b] - hist[a]);
  for (const bin of order) {
    if (owner[bin] !== -1 || hist[bin] < sideArea * 0.01 || peaks.length >= 16) continue;
    const id = peaks.length;
    peaks.push(bin);
    for (let k = -4; k <= 4; k++) {
      const b = (bin + k + 180) % 180;
      if (owner[b] === -1) owner[b] = id;
    }
  }

  const faces: PlinthFace[] = [];
  for (let id = 0; id < peaks.length; id++) {
    const members = side.filter((t) => owner[Math.floor(((Math.atan2(ny[t], nx[t]) * 180) / Math.PI + 360) % 360 / 2) % 180] === id);
    let sx = 0, sy = 0, sa = 0;
    for (const t of members) { sx += nx[t] * area[t]; sy += ny[t] * area[t]; sa += area[t]; }
    if (sa < sideArea * 0.03) continue;
    const len = Math.hypot(sx, sy);
    const n: [number, number] = [sx / len, sy / len];
    // plano: a mediana da distância dos centros (pedaços soltos não puxam), depois
    // a média só do que está colado nela
    const dist = members.map((t) => {
      const o = t * 9;
      return n[0] * (v[o] + v[o + 3] + v[o + 6]) / 3 + n[1] * (v[o + 1] + v[o + 4] + v[o + 7]) / 3;
    });
    const sorted = members.map((t, i) => [dist[i], area[t]] as const).sort((a, b) => a[0] - b[0]);
    let median = sorted[0][0];
    for (let acc = 0, i = 0; i < sorted.length; i++) {
      acc += sorted[i][1];
      if (acc >= sa / 2) { median = sorted[i][0]; break; }
    }
    let sd = 0, sd2 = 0, inArea = 0;
    const inliers: number[] = [];
    members.forEach((t, i) => {
      if (Math.abs(dist[i] - median) > 1) return;
      inliers.push(t);
      sd += dist[i] * area[t]; sd2 += dist[i] * dist[i] * area[t]; inArea += area[t];
    });
    if (inArea < sideArea * 0.03) continue;
    const d = sd / inArea;
    const rough = Math.sqrt(Math.max(0, sd2 / inArea - d * d));
    // extensão da parte plana (só os vértices perto do plano)
    let t0 = Infinity, t1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    const tol = Math.max(0.5, rough * 2);
    for (const t of inliers) {
      for (let k = 0; k < 3; k++) {
        const o = t * 9 + k * 3;
        if (Math.abs(n[0] * v[o] + n[1] * v[o + 1] - d) > tol) continue;
        const along = -n[1] * v[o] + n[0] * v[o + 1];
        t0 = Math.min(t0, along); t1 = Math.max(t1, along);
        z0 = Math.min(z0, v[o + 2]); z1 = Math.max(z1, v[o + 2]);
      }
    }
    if (t1 - t0 > 2 && z1 - z0 > 2) faces.push({ n, d, t0, t1, z0, z1, rough });
  }
  return faces.length ? { top, faces } : null;
}

/** A face reta da base mais virada para o lado pedido (até ~35° de diferença). */
export function faceOf(plinth: Plinth, side: NameSide): PlinthFace | undefined {
  const [dx, dy] = SIDE_DIR[side];
  let best: PlinthFace | undefined, bestDot = 0.82;
  for (const f of plinth.faces) {
    const dot = f.n[0] * dx + f.n[1] * dy;
    if (dot > bestDot) { bestDot = dot; best = f; }
  }
  return best;
}

/**
 * Onde o nome vai quando o dono não escolheu: na frente; numa base comprida no
 * sentido em que o pet olha (pet em pé, de perfil), na lateral, que é a face
 * larga que aparece na foto.
 */
export function autoSide(plinth: Plinth): NameSide {
  const span = (a: NameSide, b: NameSide) => {
    const fa = faceOf(plinth, a), fb = faceOf(plinth, b);
    return fa && fb ? fa.d + fb.d : null;
  };
  const depth = span("frente", "tras");
  const width = span("lateral-esq", "lateral-dir");
  return depth && width && depth / width >= 1.25 ? "lateral-esq" : "frente";
}

// ───────── 2. As letras ─────────

/** O nome como dá para gravar: letra sem desenho na fonte vira a letra sem acento, ou sai. */
export function printableName(name: string): { text: string; dropped: string[] } {
  let text = "";
  const dropped: string[] = [];
  for (const ch of name.toUpperCase()) {
    if (LETRAS.glyphs[ch]) { text += ch; continue; }
    const plain = ch.normalize("NFD").replace(/\p{M}/gu, "");
    if (plain && [...plain].every((c) => LETRAS.glyphs[c])) text += plain;
    else dropped.push(ch);
  }
  return { text: text.replace(/\s+/g, " ").trim(), dropped };
}

/**
 * Letras posicionadas (unidades da fonte, linha de base da última linha em y = 0).
 * `band`: altura da faixa das maiúsculas (de uma linha, ou das duas com o espaço).
 */
type Layout = { edges: Float64Array; width: number; yMin: number; yMax: number; band: number; lines: string[] };

/** Espaço entre duas linhas, em frações da altura da maiúscula. */
const LINE_GAP = 0.4;

/** Posiciona as letras de cada linha, centralizadas, e devolve as arestas dos contornos. */
function layout(lines: string[], extraUnits: number): Layout {
  const cap = LETRAS.capHeight;
  const placed = lines.map((line) => {
    const edges: number[] = [];
    let x = 0, xMax = 0;
    const chars = [...line];
    chars.forEach((ch, i) => {
      const [advance, contours] = LETRAS.glyphs[ch];
      for (const c of contours) {
        for (let k = 0; k < c.length; k += 2) {
          const j = (k + 2) % c.length;
          edges.push(x + c[k], c[k + 1], x + c[j], c[j + 1]);
          xMax = Math.max(xMax, x + c[k]);
        }
      }
      x += advance + (i < chars.length - 1 ? extraUnits : 0);
    });
    return { edges, width: Math.max(x, xMax) };
  });
  const width = Math.max(...placed.map((p) => p.width));
  const edges: number[] = [];
  let yMin = Infinity, yMax = -Infinity;
  placed.forEach((p, k) => {
    const dx = (width - p.width) / 2;
    const dy = (lines.length - 1 - k) * cap * (1 + LINE_GAP);
    for (let i = 0; i < p.edges.length; i += 4) {
      edges.push(p.edges[i] + dx, p.edges[i + 1] + dy, p.edges[i + 2] + dx, p.edges[i + 3] + dy);
      yMin = Math.min(yMin, p.edges[i + 1] + dy); yMax = Math.max(yMax, p.edges[i + 1] + dy);
    }
  });
  if (!Number.isFinite(yMin)) { yMin = 0; yMax = cap; }
  const band = cap * (lines.length + (lines.length - 1) * LINE_GAP);
  return { edges: Float64Array.from(edges), width, yMin, yMax, band, lines };
}

/**
 * Quanto o traço engrossa (raio, mm) para a letra imprimir bem. Na PT Serif Bold
 * os traços finos e as serifas têm 6% a 9% da altura da letra: em letra pequena
 * engrossa até eles ficarem com ~0,9 mm (o bico de 0,4 mm imprime); em letra
 * grande quase não mexe, para não perder o desenho da fonte.
 */
const boldRadius = (letterMm: number) => Math.max(0.04, (0.9 - 0.08 * letterMm) / 2);

type Fit = { letterMm: number; layout: Layout; radius: number };

/** O maior tamanho de letra que cabe na face, com margem, para estas linhas. */
function fitLines(lines: string[], face: PlinthFace): Fit {
  const cap = LETRAS.capHeight;
  const faceH = face.z1 - face.z0, faceW = face.t1 - face.t0;
  // a faixa das maiúsculas ocupa no máximo metade da face (uma linha) ou 3/4 (duas)
  const byBand = (lay: Layout) => (faceH * (lines.length > 1 ? 0.75 : 0.5) * cap) / lay.band;
  let letterMm = Math.min(MAX_LETTER_MM, faceH * 0.5);
  let fit: Fit | undefined;
  for (let pass = 0; pass < 3; pass++) {
    const radius = boldRadius(letterMm);
    const rUnits = (radius / letterMm) * cap;
    // espaço entre letras: o normal da fonte + o que o traço engrossado come
    const lay = layout(lines, cap * 0.05 + 2 * rUnits);
    const byWidth = (0.86 * faceW * cap) / (lay.width + 2 * rUnits);
    const byHeight = (0.82 * faceH * cap) / (lay.yMax - lay.yMin + 2 * rUnits);
    letterMm = Math.min(MAX_LETTER_MM, byBand(lay), byWidth, byHeight);
    fit = { letterMm, layout: lay, radius: boldRadius(letterMm) };
  }
  return fit!;
}

/** Uma linha; se a letra ficar pequena e o nome tiver espaço, tenta quebrar em duas. */
function fitText(text: string, face: PlinthFace): Fit {
  const one = fitLines([text], face);
  const spaces = [...text.matchAll(/ /g)].map((m) => m.index!);
  if (one.letterMm >= 6 || !spaces.length) return one;
  // quebra no espaço mais perto do meio
  const middle = text.length / 2;
  const at = spaces.reduce((best, i) => (Math.abs(i - middle) < Math.abs(best - middle) ? i : best));
  const two = fitLines([text.slice(0, at), text.slice(at + 1)], face);
  return two.letterMm > one.letterMm * 1.1 ? two : one;
}

// ───────── 3. A malha das letras ─────────

type Grid = { w: number; h: number; on: Uint8Array; px: number; x0: number; y1: number };

/** Preenche os contornos numa grade (regra do enrolamento diferente de zero) e engrossa o traço. */
function rasterize(fit: Fit, shiftY: number): Grid {
  const { layout: lay, letterMm, radius } = fit;
  const s = letterMm / LETRAS.capHeight;
  // grade bem mais fina que o bico da impressora (0,4 mm): o degrau não aparece
  const px = Math.min(0.16, Math.max(0.08, letterMm / 60));
  const halfW = (lay.width * s) / 2;
  const pad = radius + 2 * px;
  const x0 = -halfW - pad, x1 = halfW + pad;
  const y0 = lay.yMin * s + shiftY - pad, y1 = lay.yMax * s + shiftY + pad;
  const w = Math.ceil((x1 - x0) / px), h = Math.ceil((y1 - y0) / px);
  const fill = new Uint8Array(w * h);
  const e = lay.edges;
  const hits: [number, number][] = [];
  for (let j = 0; j < h; j++) {
    const y = y1 - (j + 0.5) * px;
    hits.length = 0;
    for (let k = 0; k < e.length; k += 4) {
      const ya = e[k + 1] * s + shiftY, yb = e[k + 3] * s + shiftY;
      if ((ya <= y && y < yb) || (yb <= y && y < ya)) {
        const xa = e[k] * s - halfW, xb = e[k + 2] * s - halfW;
        hits.push([xa + ((y - ya) / (yb - ya)) * (xb - xa), ya < yb ? 1 : -1]);
      }
    }
    hits.sort((a, b) => a[0] - b[0]);
    let wind = 0;
    for (let k = 0; k < hits.length - 1; k++) {
      wind += hits[k][1];
      if (wind === 0) continue;
      const from = Math.max(0, Math.ceil((hits[k][0] - x0) / px - 0.5));
      const to = Math.min(w - 1, Math.floor((hits[k + 1][0] - x0) / px - 0.5));
      for (let i = from; i <= to; i++) fill[j * w + i] = 1;
    }
  }

  // traço mais grosso: cada ponto vira um disco
  const r = radius / px;
  const disk: [number, number][] = [];
  for (let dj = -Math.ceil(r); dj <= Math.ceil(r); dj++) {
    for (let di = -Math.ceil(r); di <= Math.ceil(r); di++) if (di * di + dj * dj <= r * r) disk.push([di, dj]);
  }
  const on = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      if (!fill[j * w + i]) continue;
      for (const [di, dj] of disk) {
        const a = i + di, b = j + dj;
        if (a >= 0 && a < w && b >= 0 && b < h) on[b * w + a] = 1;
      }
    }
  }
  // dois quadrados que só se tocam na quina deixariam a malha "não variedade": fecha a quina
  for (let changed = true; changed; ) {
    changed = false;
    for (let j = 0; j < h - 1; j++) {
      for (let i = 0; i < w - 1; i++) {
        const a = on[j * w + i], b = on[j * w + i + 1], c = on[(j + 1) * w + i], d = on[(j + 1) * w + i + 1];
        if (a && d && !b && !c) { on[j * w + i + 1] = 1; changed = true; }
        else if (b && c && !a && !d) { on[j * w + i] = 1; changed = true; }
      }
    }
  }
  return { w, h, on, px, x0, y1 };
}

/**
 * Cada ponto aceso da grade vira uma coluna de `depth` mm (de `-embed` a
 * `+relief` na direção da normal da face). Só as paredes entre aceso e apagado
 * entram, então a malha sai fechada. Devolve os triângulos no formato do STL.
 */
function reliefTriangles(grid: Grid, place: (x: number, y: number, w: number) => [number, number, number], relief: number, embed: number): Uint8Array {
  const { w, h, on, px, x0, y1 } = grid;
  const at = (i: number, j: number) => i >= 0 && i < w && j >= 0 && j < h && on[j * w + i] === 1;
  let tris = 0;
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      if (!at(i, j)) continue;
      tris += 4 + 2 * (+!at(i, j + 1) + +!at(i + 1, j) + +!at(i, j - 1) + +!at(i - 1, j));
    }
  }
  const out = new Uint8Array(tris * 50);
  const view = new DataView(out.buffer);
  let n = 0;
  const corner = (i: number, j: number, depth: number) => place(x0 + i * px, y1 - j * px, depth);
  const tri = (a: number[], b: number[], c: number[]) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    const len = Math.hypot(cx, cy, cz) || 1;
    const o = n * 50;
    view.setFloat32(o, cx / len, true); view.setFloat32(o + 4, cy / len, true); view.setFloat32(o + 8, cz / len, true);
    [a, b, c].forEach((p, k) => p.forEach((x, m) => view.setFloat32(o + 12 + k * 12 + m * 4, x, true)));
    n++;
  };
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      if (!at(i, j)) continue;
      // quinas do ponto: a = em cima à esquerda, b = em cima à direita, c = embaixo à direita, d = embaixo à esquerda
      const A = corner(i, j, relief), B = corner(i + 1, j, relief), C = corner(i + 1, j + 1, relief), D = corner(i, j + 1, relief);
      const a = corner(i, j, -embed), b = corner(i + 1, j, -embed), c = corner(i + 1, j + 1, -embed), d = corner(i, j + 1, -embed);
      tri(D, C, B); tri(D, B, A); // frente (para fora da base)
      tri(d, b, c); tri(d, a, b); // fundo (dentro da base)
      // paredes: percorrendo a borda com o ponto à esquerda, a parede fica virada para fora
      const wall = (pLow: number[], qLow: number[], qHigh: number[], pHigh: number[]) => { tri(pLow, qLow, qHigh); tri(pLow, qHigh, pHigh); };
      if (!at(i, j + 1)) wall(d, c, C, D); // embaixo
      if (!at(i + 1, j)) wall(c, b, B, C); // direita
      if (!at(i, j - 1)) wall(b, a, A, B); // em cima
      if (!at(i - 1, j)) wall(a, d, D, A); // esquerda
    }
  }
  return out;
}

// ───────── 4. Juntando ─────────

export type EngraveResult =
  | { ok: true; stl: Uint8Array; side: NameSide; letterMm: number; text: string; lines: number; dropped: string[] }
  | { ok: false; stl: Uint8Array; reason: EngraveProblem };

/**
 * no_base: não achei uma base com faces retas; no_face: o lado pedido não tem
 * face reta; too_long: no tamanho que cabe, a letra ficaria pequena demais;
 * no_letters: o nome não tem nenhuma letra que a fonte desenhe.
 */
export type EngraveProblem = "no_base" | "no_face" | "too_long" | "no_letters";

/**
 * Grava `name` (já em maiúsculas) na base. `side: "auto"` escolhe o lado. Se não
 * der (base não encontrada, nome longo demais para a base), devolve o STL sem o
 * nome e o motivo: aí o dono acrescenta o texto no fatiador.
 */
export function engraveName(stlIn: Uint8Array, name: string, side: NameSide | "auto"): EngraveResult {
  const base = withoutName(stlIn);
  const count = sculptureTriangles(base);
  const { text, dropped } = printableName(name);
  if (!text) return { ok: false, stl: base, reason: "no_letters" };
  const plinth = findPlinth(base);
  if (!plinth) return { ok: false, stl: base, reason: "no_base" };

  // o lado pedido; no automático, se a letra ficar pequena demais, o lado onde ela fica maior
  const tryFace = (s: NameSide) => {
    const face = faceOf(plinth, s);
    return face ? { side: s, face, fit: fitText(text, face) } : undefined;
  };
  let choice = tryFace(side === "auto" ? autoSide(plinth) : side);
  if (side === "auto" && (!choice || choice.fit.letterMm < 5)) {
    for (const s of ["frente", "lateral-esq", "lateral-dir", "tras"] as const) {
      const other = tryFace(s);
      if (other && (!choice || other.fit.letterMm > choice.fit.letterMm * 1.15)) choice = other;
    }
  }
  if (!choice) return { ok: false, stl: base, reason: side === "auto" ? "no_base" : "no_face" };
  if (choice.fit.letterMm < MIN_LETTER_MM) return { ok: false, stl: base, reason: "too_long" };

  const { face, fit } = choice;
  const L = fit.letterMm;
  // na altura: a faixa das maiúsculas no meio da face (acentos e cedilha não podem sair dela)
  const s = L / LETRAS.capHeight;
  const half = (face.z1 - face.z0) / 2 - 0.6;
  let shiftY = (-fit.layout.band * s) / 2;
  shiftY = Math.min(shiftY, half - fit.radius - fit.layout.yMax * s);
  shiftY = Math.max(shiftY, -half + fit.radius - fit.layout.yMin * s);
  const grid = rasterize(fit, shiftY);

  // eixo da escrita (da esquerda para a direita, para quem olha a face) e centro
  const [nx, ny] = face.n;
  const rx = -ny, ry = nx;
  const tc = (face.t0 + face.t1) / 2, zc = (face.z0 + face.z1) / 2;
  const cx = nx * face.d + rx * tc, cy = ny * face.d + ry * tc;
  const place = (x: number, y: number, w: number): [number, number, number] => [cx + x * rx + w * nx, cy + x * ry + w * ny, zc + y];
  const relief = Math.min(1.4, Math.max(0.7, L * 0.12));
  const embed = Math.min(2.5, 1 + face.rough * 3);
  const letters = reliefTriangles(grid, place, relief, embed);

  const added = letters.byteLength / 50;
  const out = new Uint8Array(84 + (count + added) * 50);
  out.set(base.subarray(0, 84 + count * 50));
  out.set(letters, 84 + count * 50);
  const view = new DataView(out.buffer);
  view.setUint32(80, count + added, true);
  // cabeçalho: mantém o texto do adaptador e marca onde a escultura termina
  let head = headerText(base).replace(/\0+$/, "").replace(/;? ?escultura=\d+/, "").slice(0, 52);
  // um cabeçalho que começa com "solid" faria o fatiador ler o arquivo como STL de texto
  if (/^\s*solid/i.test(head) || !head.trim()) head = "AUmor de Patas";
  out.fill(0, 0, 80);
  out.set(new TextEncoder().encode(`${head}; escultura=${count}`).subarray(0, 80));
  return { ok: true, stl: out, side: choice.side, letterMm: Math.round(L * 10) / 10, text, lines: fit.layout.lines.length, dropped };
}
