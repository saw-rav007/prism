// Deterministic generated product art (slice 3, tier A).
//
// Pure function: SKU attributes -> an ArtSpec (a list of primitive SVG shapes). The React
// component renders the spec as elements (no innerHTML), so no string from the catalogue is ever
// parsed as markup. Every output value is a number, a hex colour from a fixed table, or an id
// built from [a-z0-9-] only.
//
// Design (DESIGN.md "Generated product art"): shape family by category, palette by brand +
// colour attribute, pattern by material, seeded by SKU id. Pattern family per brand:
// fern-and-flint = topographic lines, nocturne = waveform, paloma = glaze blobs.

import type { Brand } from '../catalogue/brands';

export type ArtInput = {
  sku: string;
  brand: Brand;
  category: string;
  colour: string;
  material: string;
};

export type ArtShape =
  | { kind: 'path'; d: string; fill: string; stroke?: string; strokeWidth?: number; opacity?: number }
  | { kind: 'rect'; x: number; y: number; w: number; h: number; rx: number; fill: string };

export type ArtSpec = {
  id: string; // unique per SKU, safe as an SVG id
  viewBox: '0 0 100 100';
  background: string;
  silhouette: string; // clip path `d`
  outline: string; // stroke colour for the silhouette edge
  shapes: ArtShape[];
};

// ---------------------------------------------------------------------------------------------
// Seeded RNG: FNV-1a 32-bit hash of the SKU -> Mulberry32.

export function hashSku(sku: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < sku.length; i++) {
    h ^= sku.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// One decimal keeps paths small and output stable across platforms.
const r1 = (n: number) => Math.round(n * 10) / 10;
const fmt = (n: number) => String(r1(n));

// ---------------------------------------------------------------------------------------------
// Colour tables. Brand palettes come from DESIGN.md / theme JSON `art.palette`; colour attributes
// map to fixed hexes. Unknown names fall back to the brand palette (never to input text).

export const BRAND_PALETTE: Record<Brand, readonly [string, string, string, string]> = {
  'fern-and-flint': ['#e9e4d6', '#5d6b4f', '#2f3a2c', '#b5653a'],
  nocturne: ['#151922', '#334566', '#4df3f5', '#8f9eff'],
  paloma: ['#f3e6d6', '#c96f4a', '#e7b98f', '#8aa38b'],
};

const COLOUR_HEX: Record<string, string> = {
  moss: '#5d6b4f',
  slate: '#5a6470',
  rust: '#a4532c',
  sand: '#cdb68c',
  olive: '#6b6a3a',
  black: '#1b1d22',
  graphite: '#3b4049',
  silver: '#aab2bd',
  cyan: '#2fd6d9',
  grey: '#7a808a',
  cream: '#efe3cc',
  terracotta: '#c0623f',
  sage: '#9aae94',
  ochre: '#c9962f',
  ivory: '#f2ecdc',
  clay: '#b07a5b',
  rose: '#d9a3a0',
};

export function colourHex(brand: Brand, colour: string): string {
  return Object.hasOwn(COLOUR_HEX, colour) ? COLOUR_HEX[colour]! : BRAND_PALETTE[brand][1];
}

// ---------------------------------------------------------------------------------------------
// Silhouettes per category, in a 100x100 box with ~10 px margin. Unknown categories get a
// rounded square so new seed data never crashes rendering.

const SILHOUETTES: Record<string, string> = {
  packs: 'M30 22 Q30 12 50 12 Q70 12 70 22 L76 80 Q76 88 68 88 L32 88 Q24 88 24 80 Z',
  shelter: 'M50 14 L88 84 L12 84 Z',
  layers: 'M36 14 L64 14 L86 30 L76 44 L68 38 L68 88 L32 88 L32 38 L24 44 L14 30 Z',
  headphones:
    'M18 62 Q18 16 50 16 Q82 16 82 62 L82 84 L64 84 L64 58 L74 58 Q72 26 50 26 Q28 26 26 58 L36 58 L36 84 L18 84 Z',
  speakers: 'M28 10 L72 10 Q78 10 78 16 L78 84 Q78 90 72 90 L28 90 Q22 90 22 84 L22 16 Q22 10 28 10 Z',
  cables: 'M14 70 Q30 20 50 50 Q70 80 86 30 L90 34 Q72 92 50 58 Q30 30 20 74 Z',
  tableware: 'M10 42 L90 42 Q88 80 50 82 Q12 80 10 42 Z',
  vases: 'M40 12 L60 12 L58 24 Q80 40 74 66 Q70 88 50 88 Q30 88 26 66 Q20 40 42 24 Z',
  drinkware: 'M24 24 L70 24 L66 82 Q66 86 62 86 L32 86 Q28 86 28 82 Z M70 36 Q86 36 86 50 Q86 64 68 64 L69 58 Q80 58 80 50 Q80 42 70 42 Z',
};
const FALLBACK_SILHOUETTE = 'M20 14 L80 14 Q86 14 86 20 L86 80 Q86 86 80 86 L20 86 Q14 86 14 80 L14 20 Q14 14 20 14 Z';

export function silhouetteFor(category: string): string {
  return Object.hasOwn(SILHOUETTES, category) ? SILHOUETTES[category]! : FALLBACK_SILHOUETTE;
}

// ---------------------------------------------------------------------------------------------
// Material -> pattern density (deterministic, no lookup table needed for new materials).

function materialDensity(material: string): number {
  return 3 + (hashSku(`m:${material}`) % 4); // 3..6
}

// ---------------------------------------------------------------------------------------------
// Pattern families.

function smoothClosed(points: Array<[number, number]>): string {
  // Closed Catmull-Rom -> cubic Bezier.
  const n = points.length;
  let d = `M${fmt(points[0]![0])} ${fmt(points[0]![1])}`;
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n]!;
    const p1 = points[i]!;
    const p2 = points[(i + 1) % n]!;
    const p3 = points[(i + 2) % n]!;
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C${fmt(c1x)} ${fmt(c1y)} ${fmt(c2x)} ${fmt(c2y)} ${fmt(p2[0])} ${fmt(p2[1])}`;
  }
  return `${d} Z`;
}

function topographic(rand: () => number, density: number, ink: string, base: string): ArtShape[] {
  const cx = 30 + rand() * 40;
  const cy = 30 + rand() * 40;
  const rings = density + 2; // 5..8
  const spokes = 8;
  const phase = Array.from({ length: spokes }, () => rand() * 0.6 + 0.7);
  const shapes: ArtShape[] = [{ kind: 'rect', x: 0, y: 0, w: 100, h: 100, rx: 0, fill: base }];
  for (let k = 1; k <= rings; k++) {
    const radius = k * (60 / rings);
    const pts: Array<[number, number]> = [];
    for (let s = 0; s < spokes; s++) {
      const a = (s / spokes) * Math.PI * 2;
      const wobble = phase[s]! + (rand() - 0.5) * 0.12;
      pts.push([cx + Math.cos(a) * radius * wobble, cy + Math.sin(a) * radius * wobble]);
    }
    shapes.push({ kind: 'path', d: smoothClosed(pts), fill: 'none', stroke: ink, strokeWidth: 0.9, opacity: 0.85 });
  }
  return shapes;
}

function waveform(rand: () => number, density: number, ink: string, base: string, glow: string): ArtShape[] {
  const shapes: ArtShape[] = [{ kind: 'rect', x: 0, y: 0, w: 100, h: 100, rx: 0, fill: base }];
  const bars = density * 4 + 4; // 16..28
  const gap = 100 / bars;
  const width = gap * 0.55;
  const f1 = 1 + rand() * 2.5;
  const f2 = 3 + rand() * 4;
  const ph = rand() * Math.PI * 2;
  for (let i = 0; i < bars; i++) {
    const t = i / (bars - 1);
    const env = Math.sin(Math.PI * t);
    const amp = 6 + 34 * env * Math.abs(0.6 * Math.sin(f1 * Math.PI * t + ph) + 0.4 * Math.sin(f2 * Math.PI * t));
    shapes.push({
      kind: 'rect',
      x: r1(i * gap + (gap - width) / 2),
      y: r1(50 - amp),
      w: r1(width),
      h: r1(amp * 2),
      rx: r1(width / 2),
      fill: i % 5 === 2 ? glow : ink,
    });
  }
  return shapes;
}

function glazeBlobs(rand: () => number, density: number, colours: string[], base: string): ArtShape[] {
  const shapes: ArtShape[] = [{ kind: 'rect', x: 0, y: 0, w: 100, h: 100, rx: 0, fill: base }];
  const blobs = Math.max(3, density - 1); // 3..5
  for (let b = 0; b < blobs; b++) {
    const cx = 15 + rand() * 70;
    const cy = 15 + rand() * 70;
    const radius = 14 + rand() * 22;
    const pts: Array<[number, number]> = [];
    const n = 7;
    for (let s = 0; s < n; s++) {
      const a = (s / n) * Math.PI * 2;
      const rr = radius * (0.7 + rand() * 0.5);
      pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
    }
    shapes.push({ kind: 'path', d: smoothClosed(pts), fill: colours[b % colours.length]!, opacity: 0.72 });
  }
  return shapes;
}

// ---------------------------------------------------------------------------------------------

// Relative luminance (sRGB) of a #rrggbb hex; used so dark colourways stay visible on dark bases.
export function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}

export function safeId(sku: string): string {
  const cleaned = sku.toLowerCase().replace(/[^a-z0-9-]/g, '-');
  return `art-${cleaned}-${hashSku(sku).toString(36)}`;
}

export function productArt(input: ArtInput): ArtSpec {
  const rand = mulberry32(hashSku(input.sku));
  const palette = BRAND_PALETTE[input.brand];
  const main = colourHex(input.brand, input.colour);
  const density = materialDensity(input.material);

  let background: string;
  let shapes: ArtShape[];
  let outline: string;
  switch (input.brand) {
    case 'fern-and-flint':
      background = palette[0];
      outline = palette[2];
      shapes = topographic(rand, density, palette[2], main);
      break;
    case 'nocturne':
      background = palette[0];
      outline = palette[2];
      // Black/graphite bars vanish on the navy base: lift them to the brand's soft violet.
      shapes = waveform(rand, density, luminance(main) < 0.08 ? palette[3] : main, palette[1], palette[2]);
      break;
    case 'paloma':
      background = palette[0];
      outline = palette[1];
      shapes = glazeBlobs(rand, density, [main, palette[2], palette[3]], palette[0]);
      break;
  }

  return {
    id: safeId(input.sku),
    viewBox: '0 0 100 100',
    background,
    silhouette: silhouetteFor(input.category),
    outline,
    shapes,
  };
}

// String form, used for snapshot tests and size budgets. Mirrors ProductArt.tsx exactly.
export function artToSvg(spec: ArtSpec, title: string): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const body = spec.shapes
    .map((s) =>
      s.kind === 'rect'
        ? `<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" rx="${s.rx}" fill="${s.fill}"/>`
        : `<path d="${s.d}" fill="${s.fill}"${s.stroke ? ` stroke="${s.stroke}" stroke-width="${s.strokeWidth}"` : ''}${s.opacity !== undefined ? ` opacity="${s.opacity}"` : ''}/>`,
    )
    .join('');
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${spec.viewBox}" role="img" aria-labelledby="${spec.id}-t">` +
    `<title id="${spec.id}-t">${esc(title)}</title>` +
    `<rect width="100" height="100" fill="${spec.background}"/>` +
    `<clipPath id="${spec.id}-c"><path d="${spec.silhouette}"/></clipPath>` +
    `<g clip-path="url(#${spec.id}-c)">${body}</g>` +
    `<path d="${spec.silhouette}" fill="none" stroke="${spec.outline}" stroke-width="1.2"/>` +
    `</svg>`
  );
}
