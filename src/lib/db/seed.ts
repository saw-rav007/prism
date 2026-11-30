import type { Brand } from '../catalogue/brands';
import type { attributes, categories, products, variants } from './schema';

// Fixed Mulberry32 seed. Keep the seed and iteration order stable to reproduce the catalogue.
export const CATALOGUE_SEED = 3105;
export const SKU_COUNT = 10_000;

const catalogue = [
  {
    brand: 'fern-and-flint',
    prefix: 'FF',
    models: 1000,
    categories: [
      {
        slug: 'packs',
        item: 'Trail Pack',
        base: 5900,
        step: 500,
        colours: ['moss', 'slate', 'rust', 'sand'],
        materials: ['recycled nylon', 'ripstop nylon', 'canvas'],
        sizes: ['18 L', '24 L', '32 L'],
      },
      {
        slug: 'shelter',
        item: 'Trail Shelter',
        base: 12900,
        step: 1500,
        colours: ['olive', 'sand', 'slate'],
        materials: ['ripstop nylon', 'recycled polyester'],
        sizes: ['1 person', '2 person', '3 person'],
      },
      {
        slug: 'layers',
        item: 'Trail Layer',
        base: 4900,
        step: 600,
        colours: ['slate', 'moss', 'rust'],
        materials: ['merino', 'recycled polyester', 'nylon'],
        sizes: ['S', 'M', 'L', 'XL'],
      },
    ],
  },
  {
    brand: 'nocturne',
    prefix: 'NC',
    models: 800,
    categories: [
      {
        slug: 'headphones',
        item: 'Headphones',
        base: 7900,
        step: 1000,
        colours: ['black', 'graphite', 'silver', 'cyan'],
        materials: ['aluminium', 'polycarbonate', 'magnesium'],
        sizes: ['compact', 'standard'],
      },
      {
        slug: 'speakers',
        item: 'Speaker',
        base: 6900,
        step: 1200,
        colours: ['black', 'graphite', 'silver'],
        materials: ['aluminium', 'polycarbonate', 'wood composite'],
        sizes: ['desktop', 'bookshelf', 'floor'],
      },
      {
        slug: 'cables',
        item: 'Audio Cable',
        base: 1200,
        step: 300,
        colours: ['black', 'grey', 'cyan'],
        materials: ['braided nylon', 'rubber'],
        sizes: ['1 m', '2 m', '3 m'],
      },
    ],
  },
  {
    brand: 'paloma',
    prefix: 'PA',
    models: 700,
    categories: [
      {
        slug: 'tableware',
        item: 'Serving Bowl',
        base: 1400,
        step: 300,
        colours: ['cream', 'terracotta', 'sage', 'ochre'],
        materials: ['stoneware', 'porcelain', 'earthenware'],
        sizes: ['16 cm', '22 cm', '28 cm'],
      },
      {
        slug: 'vases',
        item: 'Vase',
        base: 2400,
        step: 400,
        colours: ['sand', 'ivory', 'clay'],
        materials: ['stoneware', 'earthenware', 'porcelain'],
        sizes: ['12 cm', '20 cm', '30 cm'],
      },
      {
        slug: 'drinkware',
        item: 'Cup',
        base: 1000,
        step: 200,
        colours: ['cream', 'rose', 'sage'],
        materials: ['stoneware', 'porcelain'],
        sizes: ['180 ml', '250 ml', '350 ml'],
      },
    ],
  },
] as const satisfies readonly {
  brand: Brand;
  prefix: string;
  models: number;
  categories: readonly {
    slug: string;
    item: string;
    base: number;
    step: number;
    colours: readonly [string, string, ...string[]];
    materials: readonly [string, ...string[]];
    sizes: readonly [string, string, ...string[]];
  }[];
}[];

const collections = ['Ridge', 'Timber', 'Cairn', 'Alder', 'Tarn', 'Scree', 'Vale', 'Dune'];
const audioSeries = ['Pulse', 'Phase', 'Relay', 'Axis', 'Vector', 'Signal', 'Trace', 'Shift'];
const potterySeries = ['Alba', 'Costa', 'Sol', 'Luna', 'Brisa', 'Mar', 'Tierra', 'Nube'];
const series = { 'fern-and-flint': collections, nocturne: audioSeries, paloma: potterySeries };

function makeRandom() {
  let state = CATALOGUE_SEED;
  return (limit: number) => {
    state = (state + 0x6d2b79f5) >>> 0;
    let bits = Math.imul(state ^ (state >>> 15), state | 1);
    bits ^= bits + Math.imul(bits ^ (bits >>> 7), bits | 61);
    return Math.floor((((bits ^ (bits >>> 14)) >>> 0) / 2 ** 32) * limit);
  };
}

export function generateCatalogue() {
  const random = makeRandom();
  const data = {
    categories: [] as (typeof categories.$inferInsert)[],
    products: [] as (typeof products.$inferInsert)[],
    variants: [] as (typeof variants.$inferInsert)[],
    attributes: [] as (typeof attributes.$inferInsert)[],
  };

  for (const { brand, prefix, models, categories: range } of catalogue) {
    for (const category of range) {
      data.categories.push({
        brand,
        slug: category.slug,
        name: category.slug[0]!.toUpperCase() + category.slug.slice(1),
      });
    }

    for (let model = 0; model < models; model++) {
      const roll = random(100);
      const category = roll < 50 ? range[0] : roll < 80 ? range[1] : range[2];
      const id = data.products.length + 1;
      const modelNumber = String(model + 1).padStart(4, '0');
      const title = `${series[brand][model % 8]} ${category.item} ${modelNumber}`;
      const ratingRoll = random(100);
      const ratingCount = ratingRoll < 18 ? 0 : ratingRoll < 85 ? 1 + random(48) : 49 + random(352);
      const ratingTenths = ratingCount === 0 ? 0 : 26 + random(13) + random(13);
      const popularity = ratingCount * 10 + random(200);
      const basePrice = category.base + random(9) * category.step;
      const material =
        category.materials[random(100) < 65 ? 0 : random(category.materials.length)]!;
      const colourStart = random(100) < 60 ? 0 : random(category.colours.length);
      const sizeStart = random(category.sizes.length - 1);
      data.products.push({
        id,
        brand,
        category: category.slug,
        title,
        ratingCount,
        ratingTenths,
        popularity,
      });

      // Two colourways in two neighbouring sizes give each model four distinct SKUs.
      for (let option = 0; option < 4; option++) {
        const sku = `${prefix}-${modelNumber}-${option + 1}`;
        const size = sizeStart + (option % 2);
        const colour =
          category.colours[(colourStart + Math.floor(option / 2)) % category.colours.length]!;
        const stockRoll = random(100);
        const stock = stockRoll < 12 ? 0 : stockRoll < 35 ? 1 + random(5) : 6 + random(95);
        data.variants.push({
          sku,
          productId: id,
          priceCents: basePrice + size * category.step,
          stock,
        });
        data.attributes.push({ sku, colour, material, size: category.sizes[size]! });
      }
    }
  }

  return data;
}
