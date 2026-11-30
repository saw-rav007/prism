import { describe, expect, it } from 'vitest';
import { generateCatalogue } from '../db/seed';
import { artToSvg, colourHex, productArt, safeId, silhouetteFor, type ArtInput } from './art';

const samples: ArtInput[] = [
  { sku: 'FF-0001-A', brand: 'fern-and-flint', category: 'packs', colour: 'moss', material: 'canvas' },
  { sku: 'NC-0420-B', brand: 'nocturne', category: 'headphones', colour: 'cyan', material: 'aluminium' },
  { sku: 'PA-0777-C', brand: 'paloma', category: 'vases', colour: 'clay', material: 'stoneware' },
];

describe('productArt', () => {
  it('is deterministic per SKU', () => {
    for (const s of samples) expect(productArt(s)).toEqual(productArt({ ...s }));
  });

  it('differs between SKUs of the same model', () => {
    const a = productArt(samples[0]!);
    const b = productArt({ ...samples[0]!, sku: 'FF-0001-B' });
    expect(a.shapes).not.toEqual(b.shapes);
  });

  it('uses one pattern family per brand', () => {
    const [ff, nc, pa] = samples.map((s) => productArt(s));
    expect(ff!.shapes.filter((s) => s.kind === 'path' && s.fill === 'none').length).toBeGreaterThan(5); // contour lines
    expect(nc!.shapes.filter((s) => s.kind === 'rect').length).toBeGreaterThan(15); // bars
    expect(pa!.shapes.filter((s) => s.kind === 'path' && s.fill !== 'none').length).toBeGreaterThanOrEqual(3); // blobs
  });

  it('snapshots one SKU per pattern family', () => {
    for (const s of samples) expect(artToSvg(productArt(s), `${s.colour} ${s.category}`)).toMatchSnapshot(s.sku);
  });

  it('never emits catalogue text as markup', () => {
    const hostile = { ...samples[0]!, sku: '"><script>x</script>', colour: '<img onerror=1>', category: '"/><x' };
    const spec = productArt(hostile);
    expect(spec.id).toMatch(/^art-[a-z0-9-]+$/);
    const svg = artToSvg(spec, '<b>title</b>');
    expect(svg).not.toMatch(/<script|<img|onerror|<b>/);
    expect(colourHex('nocturne', '<img>')).toMatch(/^#[0-9a-f]{6}$/);
    expect(silhouetteFor('constructor')).toMatch(/^M/); // no prototype lookup
  });

  it('gives distinct ids even when sanitised SKUs collide', () => {
    expect(safeId('AB_1')).not.toBe(safeId('AB 1'));
  });

  it('stays inside the size budget for the whole seeded catalogue', () => {
    const { variants, attributes, products } = generateCatalogue();
    const productById = new Map(products.map((p) => [p.id, p]));
    const attrBySku = new Map(attributes.map((a) => [a.sku, a]));
    let max = 0;
    let total = 0;
    const ids = new Set<string>();
    for (const v of variants) {
      const p = productById.get(v.productId)!;
      const a = attrBySku.get(v.sku)!;
      const spec = productArt({ sku: v.sku, brand: p.brand, category: p.category, colour: a.colour, material: a.material });
      ids.add(spec.id);
      const len = artToSvg(spec, p.title).length;
      max = Math.max(max, len);
      total += len;
    }
    expect(ids.size).toBe(variants.length);
    expect(max).toBeLessThan(4000); // bytes per inline SVG, before gzip
    expect(total / variants.length).toBeLessThan(2600);
  });
});
