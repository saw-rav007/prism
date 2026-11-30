import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ProductArt } from '@/components/ProductArt';
import { generateCatalogue } from '../db/seed';
import { BRAND_ART, colourHex, materialParams, productArt, silhouetteFor, type ArtInput } from './art';

const samples: ArtInput[] = [
  { sku: 'FF-0001-A', brand: 'fern-and-flint', category: 'packs', colour: 'moss', material: 'canvas' },
  { sku: 'NC-0420-B', brand: 'nocturne', category: 'headphones', colour: 'cyan', material: 'aluminium' },
  { sku: 'PA-0777-C', brand: 'paloma', category: 'vases', colour: 'clay', material: 'stoneware' },
];

const render = (input: ArtInput, title = 'art') => renderToStaticMarkup(<ProductArt {...input} title={title} />);
const utf8 = (s: string) => Buffer.byteLength(s, 'utf8');

function seeded() {
  const { variants, attributes, products } = generateCatalogue();
  const productById = new Map(products.map((p) => [p.id, p]));
  const attrBySku = new Map(attributes.map((a) => [a.sku, a]));
  return variants.map((v) => {
    const p = productById.get(v.productId)!;
    const a = attrBySku.get(v.sku)!;
    return { input: { sku: v.sku, brand: p.brand, category: p.category, colour: a.colour, material: a.material }, title: p.title };
  });
}

describe('productArt', () => {
  it('is deterministic per SKU', () => {
    for (const s of samples) expect(productArt(s)).toEqual(productArt({ ...s }));
  });

  it('differs between SKUs of the same model', () => {
    expect(productArt(samples[0]!).shapes).not.toEqual(productArt({ ...samples[0]!, sku: 'FF-0001-B' }).shapes);
  });

  it('reads palette and pattern from the theme art tokens', () => {
    expect(BRAND_ART.paloma.pattern).toBe('glaze');
    for (const s of samples) expect(productArt(s).background).toBe(BRAND_ART[s.brand].palette[0]);
  });

  it('changes with colour alone, including dark Nocturne colourways', () => {
    const base = { sku: 'NC-1', brand: 'nocturne', category: 'speakers', material: 'aluminium' } as const;
    const looks = ['black', 'graphite', 'silver'].map((colour) => JSON.stringify(productArt({ ...base, colour }).shapes));
    expect(new Set(looks).size).toBe(3);
  });

  it('changes with material alone for every seeded material pair in a category', () => {
    const seen = new Map<string, Set<string>>();
    for (const { input } of seeded()) {
      const k = `${input.brand}/${input.category}`;
      if (!seen.has(k)) seen.set(k, new Set());
      seen.get(k)!.add(input.material);
    }
    for (const [k, mats] of seen) {
      const params = [...mats].map((m) => JSON.stringify(materialParams(m)));
      expect(new Set(params).size, k).toBe(mats.size);
    }
  });

  it('keeps the colourway blob inside the silhouette for every seeded Paloma SKU', () => {
    for (const { input } of seeded()) {
      if (input.brand !== 'paloma') continue;
      const spec = productArt(input);
      const blob = spec.shapes.at(-1)!; // colourway blob is drawn last
      expect(blob.fill).toBe(colourHex('paloma', input.colour));
      // Its on-curve points average close to the category anchor (well inside the silhouette).
      const nums = blob.d.replace(/[MCZ]/g, ' ').trim().split(/\s+/).map(Number);
      const pts: Array<[number, number]> = [];
      for (let i = 0; i + 1 < nums.length; i += 6) pts.push([nums[i]!, nums[i + 1]!]);
      const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
      const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
      const sil = silhouetteFor(input.category);
      expect(Math.hypot(cx - sil.anchor[0], cy - sil.anchor[1])).toBeLessThan(sil.reach);
    }
  });

  it('snapshots the rendered SVG for one SKU per pattern family', () => {
    for (const s of samples) expect(render(s, `${s.colour} ${s.category}`)).toMatchSnapshot(s.sku);
  });

  it('escapes the title and never emits catalogue text as markup', () => {
    const hostile = { ...samples[0]!, sku: '"><script>x</script>', colour: '<img onerror=1>', category: 'constructor', material: '__proto__' };
    const html = render(hostile, '<b>title</b>');
    expect(html).not.toMatch(/<script|<img|onerror|<b>/);
    expect(html).toContain('&lt;b&gt;title&lt;/b&gt;');
  });

  it('gives each rendered instance its own ids (same SKU twice on one page)', () => {
    const html = renderToStaticMarkup(
      <>
        <ProductArt {...samples[0]!} title="a" />
        <ProductArt {...samples[0]!} title="b" />
      </>,
    );
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    expect(ids).toHaveLength(4);
    expect(new Set(ids).size).toBe(4);
    for (const id of ids) expect(html).toMatch(new RegExp(`(url\\(#${id}\\)|aria-labelledby="${id}")`));
  });

  it('stays inside the markup budget for the whole seeded catalogue (real render, UTF-8 bytes)', () => {
    let max = 0;
    let total = 0;
    const rows = seeded();
    for (const { input, title } of rows) {
      const n = utf8(render(input, title));
      max = Math.max(max, n);
      total += n;
    }
    expect(max).toBeLessThan(3600);
    expect(total / rows.length).toBeLessThan(2400);
  });

  it('renders at most 10 SVG elements per card', () => {
    for (const s of samples) expect(render(s).match(/<(rect|path|g|clipPath|title)\b/g)!.length).toBeLessThanOrEqual(10);
  });
});
