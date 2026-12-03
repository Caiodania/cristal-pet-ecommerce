// Extrai o contorno das letras que o nome do pet pode ter e grava em
// server/stl/letras.ts. É o que o servidor usa para gravar o nome em relevo na
// base do arquivo 3D (server/stl/nome-na-base.ts), sem depender de biblioteca de
// fontes nem de arquivo de fonte na função da Netlify.
//
// Fonte: PT Serif Bold (ParaType, SIL Open Font License 1.1; a licença está em
// scripts/fontes/PT_Serif-OFL.txt). É serifada como o nome na prévia da IA e nas
// fotos da loja, e forte o bastante para imprimir pequeno. O servidor ainda
// engrossa os traços finos (serifas) na hora de gravar.
//
// Uso: node scripts/gerar-letras.mjs [fonte.ttf]   (TrueType com contornos "glyf";
// só precisa rodar de novo para trocar de fonte ou acrescentar letras; o arquivo
// gerado vai para o repositório)

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const FONT = process.argv[2] ?? "scripts/fontes/PT_Serif-Web-Bold.ttf";
const OUT = "server/stl/letras.ts";

const b = readFileSync(FONT);
const tables = {};
for (let i = 0; i < b.readUInt16BE(4); i++) {
  const at = 12 + i * 16;
  tables[b.toString("latin1", at, at + 4)] = b.readUInt32BE(at + 8);
}
for (const t of ["head", "maxp", "hhea", "hmtx", "cmap", "loca", "glyf", "OS/2", "name"]) {
  if (tables[t] === undefined) throw new Error(`a fonte não tem a tabela ${t}`);
}

const unitsPerEm = b.readUInt16BE(tables.head + 18);
const longLoca = b.readInt16BE(tables.head + 50) === 1;
const numGlyphs = b.readUInt16BE(tables.maxp + 4);
const numHMetrics = b.readUInt16BE(tables.hhea + 34);
const capHeight = b.readInt16BE(tables["OS/2"] + 88);

/** Texto da tabela "name" (Windows, Unicode). 0 = copyright, 4 = nome completo, 13/14 = licença. */
function nameEntry(id) {
  const n = tables.name;
  const strings = n + b.readUInt16BE(n + 4);
  for (let i = 0; i < b.readUInt16BE(n + 2); i++) {
    const r = n + 6 + i * 12;
    if (b.readUInt16BE(r) !== 3 || b.readUInt16BE(r + 6) !== id) continue;
    const at = strings + b.readUInt16BE(r + 10), len = b.readUInt16BE(r + 8);
    let out = "";
    for (let k = 0; k < len; k += 2) out += String.fromCharCode(b.readUInt16BE(at + k));
    return out.replace(/\s+/g, " ").trim();
  }
  return "";
}
const fontName = nameEntry(4) || path.basename(FONT);
const copyright = nameEntry(0);

const advance = (g) => b.readUInt16BE(tables.hmtx + Math.min(g, numHMetrics - 1) * 4);
const glyphOffset = (g) =>
  longLoca ? [b.readUInt32BE(tables.loca + g * 4), b.readUInt32BE(tables.loca + g * 4 + 4)] : [b.readUInt16BE(tables.loca + g * 2) * 2, b.readUInt16BE(tables.loca + g * 2 + 2) * 2];

// cmap: subtabela Windows Unicode, formato 4 (BMP)
function cmapLookup() {
  const c = tables.cmap;
  let sub;
  for (let i = 0; i < b.readUInt16BE(c + 2); i++) {
    const r = c + 4 + i * 8;
    if (b.readUInt16BE(r) === 3 && b.readUInt16BE(r + 2) === 1) sub = c + b.readUInt32BE(r + 4);
  }
  if (sub === undefined || b.readUInt16BE(sub) !== 4) throw new Error("cmap formato 4 não encontrado");
  const segX2 = b.readUInt16BE(sub + 6);
  const ends = sub + 14, starts = ends + segX2 + 2, deltas = starts + segX2, ranges = deltas + segX2;
  return (code) => {
    for (let s = 0; s < segX2 / 2; s++) {
      if (b.readUInt16BE(ends + s * 2) < code) continue;
      const start = b.readUInt16BE(starts + s * 2);
      if (start > code) return 0;
      const delta = b.readInt16BE(deltas + s * 2);
      const ro = b.readUInt16BE(ranges + s * 2);
      if (ro === 0) return (code + delta) & 0xffff;
      const g = b.readUInt16BE(ranges + s * 2 + ro + (code - start) * 2);
      return g === 0 ? 0 : (g + delta) & 0xffff;
    }
    return 0;
  };
}

/** Pontos de cada contorno ([x, y, naCurva]) de um glifo, com componentes resolvidos. */
function contours(g, depth = 0) {
  if (depth > 6) throw new Error("glifo composto profundo demais");
  const [start, end] = glyphOffset(g);
  if (end <= start) return [];
  const at = tables.glyf + start;
  const n = b.readInt16BE(at);
  if (n >= 0) {
    const endPts = Array.from({ length: n }, (_, i) => b.readUInt16BE(at + 10 + i * 2));
    const count = n ? endPts[n - 1] + 1 : 0;
    let p = at + 10 + n * 2;
    p += 2 + b.readUInt16BE(p); // instruções
    const flags = [];
    while (flags.length < count) {
      const f = b[p++];
      flags.push(f);
      if (f & 8) for (let r = b[p++]; r > 0; r--) flags.push(f);
    }
    const xs = [], ys = [];
    for (const [arr, short, same] of [[xs, 2, 16], [ys, 4, 32]]) {
      let v = 0;
      for (const f of flags) {
        if (f & short) { const d = b[p++]; v += f & same ? d : -d; }
        else if (!(f & same)) { v += b.readInt16BE(p); p += 2; }
        arr.push(v);
      }
    }
    const out = [];
    let from = 0;
    for (const e of endPts) {
      out.push(Array.from({ length: e - from + 1 }, (_, k) => [xs[from + k], ys[from + k], (flags[from + k] & 1) === 1]));
      from = e + 1;
    }
    return out;
  }
  // composto (letras acentuadas: base + acento)
  const out = [];
  let p = at + 10, more = true;
  while (more) {
    const flags = b.readUInt16BE(p), child = b.readUInt16BE(p + 2);
    p += 4;
    let dx, dy;
    if (flags & 1) { dx = b.readInt16BE(p); dy = b.readInt16BE(p + 2); p += 4; }
    else { dx = b.readInt8(p); dy = b.readInt8(p + 1); p += 2; }
    if (!(flags & 2)) throw new Error("composto por pontos (não suportado)");
    let m = [1, 0, 0, 1];
    const f2 = (o) => b.readInt16BE(o) / 16384;
    if (flags & 8) { const s = f2(p); m = [s, 0, 0, s]; p += 2; }
    else if (flags & 0x40) { m = [f2(p), 0, 0, f2(p + 2)]; p += 4; }
    else if (flags & 0x80) { m = [f2(p), f2(p + 2), f2(p + 4), f2(p + 6)]; p += 8; }
    for (const c of contours(child, depth + 1)) {
      out.push(c.map(([x, y, on]) => [Math.round(m[0] * x + m[2] * y + dx), Math.round(m[1] * x + m[3] * y + dy), on]));
    }
    more = (flags & 0x20) !== 0;
  }
  return out;
}

/** Contorno quadrático do TrueType → polígono (curvas viram segmentos curtos). */
function flatten(points) {
  const pts = points.slice();
  // começa num ponto na curva (se não houver, usa o meio entre os dois primeiros)
  let first = pts.findIndex((q) => q[2]);
  if (first < 0) {
    pts.unshift([(pts[0][0] + pts[pts.length - 1][0]) / 2, (pts[0][1] + pts[pts.length - 1][1]) / 2, true]);
    first = 0;
  }
  const ring = [...pts.slice(first), ...pts.slice(0, first)];
  const out = [[ring[0][0], ring[0][1]]];
  let cur = ring[0];
  const tol = unitsPerEm * 0.012;
  for (let i = 1; i <= ring.length; i++) {
    const q = ring[i % ring.length];
    if (q[2]) { out.push([q[0], q[1]]); cur = q; continue; }
    const next = ring[(i + 1) % ring.length];
    const end = next[2] ? next : [(q[0] + next[0]) / 2, (q[1] + next[1]) / 2, true];
    const len = Math.hypot(q[0] - cur[0], q[1] - cur[1]) + Math.hypot(end[0] - q[0], end[1] - q[1]);
    const steps = Math.max(2, Math.min(12, Math.ceil(len / (tol * 6))));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps, a = (1 - t) * (1 - t), m = 2 * (1 - t) * t, z = t * t;
      out.push([a * cur[0] + m * q[0] + z * end[0], a * cur[1] + m * q[1] + z * end[1]]);
    }
    cur = end;
    if (next[2]) i++;
  }
  // tira o ponto final repetido e pontos colados
  const clean = [];
  for (const [x, y] of out) {
    const rx = Math.round(x), ry = Math.round(y);
    const last = clean[clean.length - 1];
    if (!last || last[0] !== rx || last[1] !== ry) clean.push([rx, ry]);
  }
  if (clean.length > 1 && clean[0][0] === clean[clean.length - 1][0] && clean[0][1] === clean[clean.length - 1][1]) clean.pop();
  return clean.flat();
}

// O que o nome pode ter depois de sanitizePetName (maiúsculas): letras latinas,
// números, espaço e ' ’ . & -
const chars = [
  " ", ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'’.&-",
  ...Array.from({ length: 0xde - 0xc0 + 1 }, (_, i) => String.fromCharCode(0xc0 + i)).filter((c) => c !== "×"),
  "Œ", "Ÿ", "Ł", "Š", "Ž",
];
const lookup = cmapLookup();
const glyphs = {};
const missing = [];
for (const ch of chars) {
  const g = lookup(ch.codePointAt(0));
  if (!g || g >= numGlyphs) { missing.push(ch); continue; }
  glyphs[ch] = [advance(g), contours(g).map(flatten).filter((c) => c.length >= 6)];
}

const body = Object.entries(glyphs)
  .map(([ch, [adv, cs]]) => `  ${JSON.stringify(ch)}: [${adv}, [${cs.map((c) => `[${c.join(",")}]`).join(", ")}]],`)
  .join("\n");
writeFileSync(
  OUT,
  `// GERADO por scripts/gerar-letras.mjs: não edite à mão.
//
// Contorno das letras (em unidades da fonte, y para cima) usadas para gravar o
// nome do pet em relevo na base do arquivo 3D. Cada letra: [avanço, contornos],
// e cada contorno é [x0, y0, x1, y1, …] (fechado, curvas já em segmentos).
//
// Derivado da fonte ${fontName}. ${copyright}
// This Font Software is licensed under the SIL Open Font License, Version 1.1
// (https://openfontlicense.org).

export type Letras = {
  unitsPerEm: number;
  /** Altura das maiúsculas: é ela que vira a "altura da letra" em milímetros. */
  capHeight: number;
  glyphs: Record<string, [number, number[][]]>;
};

export const LETRAS: Letras = {
  unitsPerEm: ${unitsPerEm},
  capHeight: ${capHeight},
  glyphs: {
${body}
  },
};
`,
);
console.log(`${path.basename(OUT)} (${fontName}): ${Object.keys(glyphs).length} letras, unitsPerEm ${unitsPerEm}, capHeight ${capHeight}${missing.length ? `, sem: ${missing.join(" ")}` : ""}`);
