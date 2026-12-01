// Deterministic generated product art (slice 3, tier A).
//
// Pure function: SKU attributes -> an ArtSpec (primitive SVG shapes). ProductArt.tsx renders the
// spec as React elements (no innerHTML), so catalogue strings are never parsed as markup. Every
// output value is a number, a hex colour from a theme token or a fixed table, or path data built
// from numbers. The only text that reaches the SVG is the <title>, which React escapes.
//
// DESIGN.md "Generated product art": shape family by category, palette by brand (theme `art`
// tokens) + colour attribute, pattern by material, seeded by SKU id. The pattern family comes
// from the theme token `art.pattern`: topographic | waveform | glaze.

import fernAndFlint from '../../themes/fern-and-flint.json';
import nocturne from '../../themes/nocturne.json';
import paloma from '../../themes/paloma.json';
import type { Brand } from '../catalogue/brands';

export type ArtInput = {
  sku: string;
  brand: Brand;
  category: string;
  colour: string;
  material: string;
};

export type ArtShape = {
  d: string;
  fill: string;
  stroke?: string;
  strokeWidth?: number;
  opacity?: number;
};

export type ArtSpec = {
  key: string; // stable per SKU; ProductArt adds a per-instance suffix for SVG ids
  viewBox: '0 0 100 100';
  background: string;
  silhouette: string; // clip path `d`
  outline: string;
  shapes: ArtShape[];
};

// ---------------------------------------------------------------------------------------------
// Theme art tokens. The full theme schema is enforced by the theme compiler at build time
// (src/themes/compiler.ts); this module also runs in the browser, so it only re-checks the two
// fields it uses instead of pulling zod into the client bundle.

type ArtTokens = { palette: readonly [string, string, string, string]; pattern: string };

function artTokens(raw: { art: { palette: string[]; pattern: string } }): ArtTokens {
  const p = raw.art.palette;
  if (p.length < 4 || p.some((c) => !/^#[0-9a-f]{6}$/i.test(c))) throw new Error('art.palette needs 4 hex colours');
  return { palette: [p[0]!, p[1]!, p[2]!, p[3]!], pattern: raw.art.pattern };
}

export const BRAND_ART: Record<Brand, ArtTokens> = {
  'fern-and-flint': artTokens(fernAndFlint),
  nocturne: artTokens(nocturne),
  paloma: artTokens(paloma),
};

// ---------------------------------------------------------------------------------------------
// Seeded RNG: FNV-1a 32-bit hash of the SKU -> Mulberry32.

export function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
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

const fmt = (n: number) => String(Math.round(n * 10) / 10);

// ---------------------------------------------------------------------------------------------
// Colour attribute -> hex. Unknown names fall back to the brand palette (never to input text).

const COLOUR_HEX: Record<string, string> = {
  moss: '#5d6b4f',
  slate: '#5a6470',
  rust: '#a4532c',
  sand: '#cdb68c',
  olive: '#6b6a3a',
  black: '#1b1d22',
  graphite: '#4a505b',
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
  return Object.hasOwn(COLOUR_HEX, colour) ? COLOUR_HEX[colour]! : BRAND_ART[brand].palette[1];
}

export function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}

// ---------------------------------------------------------------------------------------------
// Silhouettes per category (100x100 box) with an anchor point well inside each shape, used to
// guarantee the colourway is visible. Unknown categories get a rounded square.

type Silhouette = { d: string; anchor: [number, number]; reach: number };

const SILHOUETTES: Record<string, Silhouette> = {
  packs: { d: 'M30 22 Q30 12 50 12 Q70 12 70 22 L76 80 Q76 88 68 88 L32 88 Q24 88 24 80 Z', anchor: [50, 55], reach: 20 },
  shelter: { d: 'M50 14 L88 84 L12 84 Z', anchor: [50, 64], reach: 14 },
  layers: { d: 'M36 14 L64 14 L86 30 L76 44 L68 38 L68 88 L32 88 L32 38 L24 44 L14 30 Z', anchor: [50, 58], reach: 15 },
  headphones: {
    d: 'M18 62 Q18 16 50 16 Q82 16 82 62 L82 84 L64 84 L64 58 L74 58 Q72 26 50 26 Q28 26 26 58 L36 58 L36 84 L18 84 Z',
    anchor: [27, 72],
    reach: 9,
  },
  speakers: { d: 'M28 10 L72 10 Q78 10 78 16 L78 84 Q78 90 72 90 L28 90 Q22 90 22 84 L22 16 Q22 10 28 10 Z', anchor: [50, 50], reach: 22 },
  cables: { d: 'M14 70 Q30 20 50 50 Q70 80 86 30 L90 34 Q72 92 50 58 Q30 30 20 74 Z', anchor: [50, 55], reach: 8 },
  tableware: { d: 'M10 42 L90 42 Q88 80 50 82 Q12 80 10 42 Z', anchor: [50, 58], reach: 18 },
  vases: { d: 'M40 12 L60 12 L58 24 Q80 40 74 66 Q70 88 50 88 Q30 88 26 66 Q20 40 42 24 Z', anchor: [50, 62], reach: 18 },
  drinkware: {
    d: 'M24 24 L70 24 L66 82 Q66 86 62 86 L32 86 Q28 86 28 82 Z M70 36 Q86 36 86 50 Q86 64 68 64 L69 58 Q80 58 80 50 Q80 42 70 42 Z',
    anchor: [47, 56],
    reach: 16,
  },
};
const FALLBACK: Silhouette = {
  d: 'M20 14 L80 14 Q86 14 86 20 L86 80 Q86 86 80 86 L20 86 Q14 86 14 80 L14 20 Q14 14 20 14 Z',
  anchor: [50, 50],
  reach: 25,
};

export function silhouetteFor(category: string): Silhouette {
  return Object.hasOwn(SILHOUETTES, category) ? SILHOUETTES[category]! : FALLBACK;
}

// ---------------------------------------------------------------------------------------------
// Material -> pattern parameters. Every seeded material has a distinct (density, variant) pair,
// so changing only the material always changes the art. Unknown materials hash into the grid.

type MaterialParams = { density: number; variant: number }; // density 3..6, variant 0..3

const MATERIAL_ORDER = [
  'recycled nylon',
  'ripstop nylon',
  'canvas',
  'recycled polyester',
  'merino',
  'nylon',
  'aluminium',
  'polycarbonate',
  'magnesium',
  'wood composite',
  'braided nylon',
  'rubber',
  'stoneware',
  'porcelain',
  'earthenware',
] as const;

export function materialParams(material: string): MaterialParams {
  const i = (MATERIAL_ORDER as readonly string[]).indexOf(material);
  const n = i >= 0 ? i : hash32(`m:${material}`) % 16;
  return { density: 3 + (n % 4), variant: Math.floor(n / 4) % 4 };
}

// ---------------------------------------------------------------------------------------------
// Pattern families.

function smoothClosed(points: Array<[number, number]>): string {
  const n = points.length;
  let d = `M${fmt(points[0]![0])} ${fmt(points[0]![1])}`;
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n]!;
    const p1 = points[i]!;
    const p2 = points[(i + 1) % n]!;
    const p3 = points[(i + 2) % n]!;
    d +=
      ` C${fmt(p1[0] + (p2[0] - p0[0]) / 6)} ${fmt(p1[1] + (p2[1] - p0[1]) / 6)}` +
      ` ${fmt(p2[0] - (p3[0] - p1[0]) / 6)} ${fmt(p2[1] - (p3[1] - p1[1]) / 6)} ${fmt(p2[0])} ${fmt(p2[1])}`;
  }
  return `${d} Z`;
}

const FULL = 'M0 0 H100 V100 H0 Z';

function topographic(rand: () => number, m: MaterialParams, ink: string, base: string): ArtShape[] {
  const cx = 30 + rand() * 40;
  const cy = 30 + rand() * 40;
  const rings = m.density + 2; // 5..8
  const spokes = 8;
  const phase = Array.from({ length: spokes }, () => rand() * 0.6 + 0.7);
  const parts: string[] = [];
  for (let k = 1; k <= rings; k++) {
    const radius = k * (60 / rings);
    const pts: Array<[number, number]> = [];
    for (let s = 0; s < spokes; s++) {
      const a = (s / spokes) * Math.PI * 2;
      const w = phase[s]! + (rand() - 0.5) * 0.12;
      pts.push([cx + Math.cos(a) * radius * w, cy + Math.sin(a) * radius * w]);
    }
    parts.push(smoothClosed(pts));
  }
  return [
    { d: FULL, fill: base },
    { d: parts.join(' '), fill: 'none', stroke: ink, strokeWidth: 0.6 + m.variant * 0.3, opacity: 0.85 },
  ];
}

// Vertical pill as path data (rx = w/2).
function pill(x: number, y: number, w: number, h: number): string {
  const r = w / 2;
  return `M${fmt(x)} ${fmt(y + r)}a${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(w)} 0v${fmt(Math.max(0, h - w))}a${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(-w)} 0z`;
}

function waveform(rand: () => number, m: MaterialParams, ink: string, base: string, glow: string): ArtShape[] {
  const bars = m.density * 4 + 4; // 16..28
  const gap = 100 / bars;
  const width = gap * (0.4 + m.variant * 0.1);
  const f1 = 1 + rand() * 2.5;
  const f2 = 3 + rand() * 4;
  const ph = rand() * Math.PI * 2;
  const main: string[] = [];
  const accent: string[] = [];
  for (let i = 0; i < bars; i++) {
    const t = i / (bars - 1);
    const env = Math.sin(Math.PI * t);
    const amp = 6 + 34 * env * Math.abs(0.6 * Math.sin(f1 * Math.PI * t + ph) + 0.4 * Math.sin(f2 * Math.PI * t));
    (i % 5 === 2 ? accent : main).push(pill(i * gap + (gap - width) / 2, 50 - amp, width, amp * 2));
  }
  return [
    { d: FULL, fill: base },
    { d: main.join(''), fill: ink },
    { d: accent.join(''), fill: glow },
  ];
}

function glaze(rand: () => number, m: MaterialParams, colours: string[], base: string, sil: Silhouette): ArtShape[] {
  const shapes: ArtShape[] = [{ d: FULL, fill: base }];
  const blobs = Math.max(3, m.density - 1); // 3..5
  for (let b = 0; b < blobs; b++) {
    // Blob 0 carries the colourway and is anchored inside the silhouette so it is always visible.
    const cx = b === 0 ? sil.anchor[0] + (rand() - 0.5) * sil.reach : 15 + rand() * 70;
    const cy = b === 0 ? sil.anchor[1] + (rand() - 0.5) * sil.reach : 15 + rand() * 70;
    const radius = b === 0 ? sil.reach * (0.9 + rand() * 0.4) : 14 + rand() * 22;
    const pts: Array<[number, number]> = [];
    for (let s = 0; s < 7; s++) {
      const a = (s / 7) * Math.PI * 2;
      const rr = radius * (0.75 + rand() * 0.4);
      pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
    }
    shapes.push({ d: smoothClosed(pts), fill: colours[b % colours.length]!, opacity: 0.6 + m.variant * 0.08 });
  }
  // Draw the colourway blob last so other blobs never fully cover it.
  shapes.push(shapes.splice(1, 1)[0]!);
  return shapes;
}

// ---------------------------------------------------------------------------------------------

export function artKey(sku: string): string {
  return `${sku.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 24)}${hash32(sku).toString(36)}`;
}

export function productArt(input: ArtInput): ArtSpec {
  const rand = mulberry32(hash32(input.sku));
  const { palette, pattern } = BRAND_ART[input.brand];
  const main = colourHex(input.brand, input.colour);
  const m = materialParams(input.material);
  const sil = silhouetteFor(input.category);

  let shapes: ArtShape[];
  switch (pattern) {
    case 'topographic':
      shapes = topographic(rand, m, palette[2], main);
      break;
    case 'waveform':
      // Dark colourways become the base (black vs graphite stay distinct) with soft-violet bars.
      shapes =
        luminance(main) < 0.08
          ? waveform(rand, m, palette[3], main, palette[2])
          : waveform(rand, m, main, palette[1], palette[2]);
      break;
    case 'glaze':
    default:
      shapes = glaze(rand, m, [main, palette[2], palette[3]], palette[0], sil);
      break;
  }

  return {
    key: artKey(input.sku),
    viewBox: '0 0 100 100',
    background: palette[0],
    silhouette: sil.d,
    outline: pattern === 'glaze' ? palette[1] : palette[2],
    shapes,
  };
}
