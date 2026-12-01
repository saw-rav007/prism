// Columnar binary index, one file per brand: public/index/<brand>.bin   (slice 5, tier A)
//
// Layout (little-endian; every section starts on a 4-byte boundary so typed arrays can view the
// buffer without copying):
//   0..3   magic "PRSM"
//   4..7   u32 header byte length H
//   8..    UTF-8 JSON header (IndexHeader), zero-padded to a multiple of 4
//   ...    sections, at the offsets the header lists (absolute, from byte 0)
//
// Columns are dictionary-encoded where it helps (category/colour/material/size as Uint8 ids).
// Sort orders are precomputed permutations (Uint16 row ids) matching the SQL ORDER BY
// (<key>, sku). Strings (sku + title per row) are one UTF-8 block "sku\ttitle\n" per row.
// Facet bitsets are derived at load time from the id columns (cheaper than shipping them).

import { compareCodePoints, type IndexRow } from './types.ts';

export const INDEX_VERSION = 1;
const MAGIC = 0x4d535250; // "PRSM" read as little-endian u32

type SectionType = 'u8' | 'u16' | 'u32';
type Section = { offset: number; length: number; type: SectionType };
const SECTIONS = [
  'price',
  'stock',
  'rating',
  'popularity',
  'category',
  'colour',
  'material',
  'size',
  'sortPopular',
  'sortPrice',
  'sortPriceDesc',
  'sortRating',
  'strings',
] as const;
type SectionName = (typeof SECTIONS)[number];

type Dicts = { category: string[]; colour: string[]; material: string[]; size: string[] };

export type IndexHeader = {
  v: number;
  brand: string;
  count: number;
  dicts: Dicts;
  sections: Record<SectionName, Section>;
};

export type CatalogueIndex = {
  brand: string;
  count: number;
  dicts: Dicts;
  price: Uint32Array;
  stock: Uint16Array;
  rating: Uint8Array;
  popularity: Uint32Array;
  category: Uint8Array;
  colour: Uint8Array;
  material: Uint8Array;
  size: Uint8Array;
  sortPopular: Uint16Array;
  sortPrice: Uint16Array;
  sortPriceDesc: Uint16Array;
  sortRating: Uint16Array;
  sku: string[];
  title: string[];
};

const align4 = (n: number) => (n + 3) & ~3;

function dictOf(values: string[]): string[] {
  const dict = [...new Set(values)].sort(compareCodePoints);
  if (dict.length > 255) throw new Error('dictionary too large for Uint8 ids');
  return dict;
}

function checkString(s: string, what: string) {
  if (/[\t\n]/.test(s)) throw new Error(`${what} contains a tab or newline: ${JSON.stringify(s)}`);
}

export function encodeIndex(brand: string, input: IndexRow[]): Uint8Array {
  // Canonical row order: by SKU, so the file is deterministic whatever order the DB returns.
  const rows = [...input].sort((a, b) => compareCodePoints(a.sku, b.sku));
  const n = rows.length;
  if (n > 0xffff) throw new Error('too many rows for Uint16 row ids');
  for (const r of rows) {
    if (r.brand !== brand) throw new Error(`row ${r.sku} is not ${brand}`);
    if (!Number.isInteger(r.priceCents) || r.priceCents < 0 || r.priceCents > 0xffffffff) throw new Error(`bad price ${r.sku}`);
    if (!Number.isInteger(r.stock) || r.stock < 0 || r.stock > 0xffff) throw new Error(`bad stock ${r.sku}`);
    if (!Number.isInteger(r.ratingTenths) || r.ratingTenths < 0 || r.ratingTenths > 50) throw new Error(`bad rating ${r.sku}`);
    if (!Number.isInteger(r.popularity) || r.popularity < 0) throw new Error(`bad popularity ${r.sku}`);
    checkString(r.sku, 'sku');
    checkString(r.title, 'title');
  }

  const dicts: Dicts = {
    category: dictOf(rows.map((r) => r.category)),
    colour: dictOf(rows.map((r) => r.colour)),
    material: dictOf(rows.map((r) => r.material)),
    size: dictOf(rows.map((r) => r.size)),
  };
  const ids = (dict: string[], key: 'category' | 'colour' | 'material' | 'size') => {
    const lookup = new Map(dict.map((v, i) => [v, i]));
    return Uint8Array.from(rows, (r) => lookup.get(r[key])!);
  };

  const order = (cmp: (a: number, b: number) => number) => {
    const perm = Array.from({ length: n }, (_, i) => i);
    // Rows are already in SKU order, so the row index is the SKU tie-break.
    perm.sort((a, b) => cmp(a, b) || a - b);
    return Uint16Array.from(perm);
  };

  const columns: Record<SectionName, Uint8Array | Uint16Array | Uint32Array> = {
    price: Uint32Array.from(rows, (r) => r.priceCents),
    stock: Uint16Array.from(rows, (r) => r.stock),
    rating: Uint8Array.from(rows, (r) => r.ratingTenths),
    popularity: Uint32Array.from(rows, (r) => r.popularity),
    category: ids(dicts.category, 'category'),
    colour: ids(dicts.colour, 'colour'),
    material: ids(dicts.material, 'material'),
    size: ids(dicts.size, 'size'),
    sortPopular: order((a, b) => rows[b]!.popularity - rows[a]!.popularity),
    sortPrice: order((a, b) => rows[a]!.priceCents - rows[b]!.priceCents),
    sortPriceDesc: order((a, b) => rows[b]!.priceCents - rows[a]!.priceCents),
    sortRating: order((a, b) => rows[b]!.ratingTenths - rows[a]!.ratingTenths),
    strings: new TextEncoder().encode(rows.map((r) => `${r.sku}\t${r.title}\n`).join('')),
  };

  // Header offsets depend on the header length; iterate until stable (2 passes in practice).
  let headerBytes = new Uint8Array(0);
  let header!: IndexHeader;
  for (let pass = 0; pass < 4; pass++) {
    let offset = 8 + align4(headerBytes.length);
    const sections = {} as Record<SectionName, Section>;
    for (const name of SECTIONS) {
      const col = columns[name];
      const type: SectionType = col instanceof Uint32Array ? 'u32' : col instanceof Uint16Array ? 'u16' : 'u8';
      sections[name] = { offset, length: col.length, type };
      offset = align4(offset + col.byteLength);
    }
    header = { v: INDEX_VERSION, brand, count: n, dicts, sections };
    const next = new TextEncoder().encode(JSON.stringify(header));
    if (next.length === headerBytes.length) break;
    headerBytes = next;
  }
  headerBytes = new TextEncoder().encode(JSON.stringify(header));

  const last = header.sections.strings;
  const out = new Uint8Array(align4(last.offset + last.length));
  const view = new DataView(out.buffer);
  view.setUint32(0, MAGIC, true);
  view.setUint32(4, headerBytes.length, true);
  out.set(headerBytes, 8);
  for (const name of SECTIONS) {
    const col = columns[name];
    out.set(new Uint8Array(col.buffer, col.byteOffset, col.byteLength), header.sections[name].offset);
  }
  return out;
}

export function decodeIndex(input: ArrayBuffer | Uint8Array): CatalogueIndex {
  // Typed-array views need the section offset to be aligned in the underlying buffer.
  const buffer =
    input instanceof Uint8Array
      ? input.byteOffset % 4 === 0
        ? (input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength) as ArrayBuffer)
        : (input.slice().buffer as ArrayBuffer)
      : input;
  const view = new DataView(buffer);
  if (buffer.byteLength < 8 || view.getUint32(0, true) !== MAGIC) throw new Error('not a Prism index');
  const headerLength = view.getUint32(4, true);
  if (8 + headerLength > buffer.byteLength) throw new Error('truncated index header');
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, headerLength))) as IndexHeader;
  if (header.v !== INDEX_VERSION) throw new Error(`index version ${header.v} unsupported`);

  const section = <T>(name: SectionName, Ctor: { new (b: ArrayBuffer, o: number, l: number): T; BYTES_PER_ELEMENT: number }) => {
    const s = header.sections[name];
    if (!s || s.offset % 4 !== 0 || s.offset + s.length * Ctor.BYTES_PER_ELEMENT > buffer.byteLength) {
      throw new Error(`bad section ${name}`);
    }
    return new Ctor(buffer, s.offset, s.length);
  };

  const strings = new TextDecoder().decode(section('strings', Uint8Array));
  const lines = strings.split('\n');
  lines.pop(); // trailing newline
  if (lines.length !== header.count) throw new Error('string block does not match row count');
  const sku: string[] = [];
  const title: string[] = [];
  for (const line of lines) {
    const tab = line.indexOf('\t');
    sku.push(line.slice(0, tab));
    title.push(line.slice(tab + 1));
  }

  const index: CatalogueIndex = {
    brand: header.brand,
    count: header.count,
    dicts: header.dicts,
    price: section('price', Uint32Array),
    stock: section('stock', Uint16Array),
    rating: section('rating', Uint8Array),
    popularity: section('popularity', Uint32Array),
    category: section('category', Uint8Array),
    colour: section('colour', Uint8Array),
    material: section('material', Uint8Array),
    size: section('size', Uint8Array),
    sortPopular: section('sortPopular', Uint16Array),
    sortPrice: section('sortPrice', Uint16Array),
    sortPriceDesc: section('sortPriceDesc', Uint16Array),
    sortRating: section('sortRating', Uint16Array),
    sku,
    title,
  };
  for (const name of ['price', 'stock', 'rating', 'popularity', 'category', 'colour', 'material', 'size', 'sortPopular', 'sortPrice', 'sortPriceDesc', 'sortRating'] as const) {
    if (index[name].length !== header.count) throw new Error(`section ${name} has the wrong length`);
  }
  return index;
}
