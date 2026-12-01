import { z } from 'zod';
import { brands } from '../lib/catalogue/brands.ts';

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const shadowColour = z.string().regex(/^#[0-9a-fA-F]{8}$/);
const pixels = z.number().int().nonnegative();
const localFamilies = {
  Geist: 'var(--prism-font-geist)',
  'Instrument Serif': 'var(--prism-font-instrument-serif)',
  'Readex Pro': 'var(--prism-font-readex-pro)',
};
const family = z
  .array(z.enum(['Geist', 'Instrument Serif', 'Readex Pro', 'serif', 'sans-serif']))
  .min(1);
const unit = z.number().min(0).max(1);

const themeSchema = z.strictObject({
  colour: z.strictObject({
    bg: hex,
    surface: hex,
    ink: hex,
    muted: hex,
    accent: hex,
    'accent-ink': hex,
    line: hex,
    sale: hex,
    focus: hex,
  }),
  type: z.strictObject({
    'display-family': family,
    'body-family': family,
    'display-weight': z.number().int().min(1).max(1000),
    tracking: z.number(),
    'scale-ratio': z.number().gt(1),
    case: z.enum(['upper', 'normal']),
  }),
  shape: z.strictObject({
    radius: z.literal([0, 6, 20]),
    'border-width': pixels,
    'card-elevation': z.tuple([
      z.number().int(),
      z.number().int(),
      pixels,
      z.number().int(),
      shadowColour,
    ]),
  }),
  density: z.strictObject({
    'grid-gap': pixels,
    'card-padding': pixels,
    'listing-columns': z.number().int().positive(),
  }),
  motion: z.strictObject({
    'duration-scale': z.literal([0.8, 1, 1.25]),
    easing: z.tuple([unit, z.number(), unit, z.number()]),
    'hover-style': z.enum(['lift', 'underline', 'glow']),
  }),
  art: z.strictObject({
    palette: z.array(hex).min(2),
    pattern: z.enum(['topographic', 'waveform', 'glaze']),
  }),
});

export type Theme = z.infer<typeof themeSchema>;

export function parseTheme(input: unknown): Theme {
  return themeSchema.parse(input);
}

function pixelsToCss(value: number) {
  return `${value}px`;
}

function fontStack(families: z.infer<typeof family>) {
  return families
    .map((name) => (name === 'serif' || name === 'sans-serif' ? name : localFamilies[name]))
    .join(', ');
}

const themeSet = z.strictObject({
  'fern-and-flint': themeSchema,
  nocturne: themeSchema,
  paloma: themeSchema,
});

export function compileThemes(input: unknown): string {
  const themes = themeSet.parse(input);
  const blocks = brands.map((brand) => {
    const { colour, type, shape, density, motion, art } = themes[brand];
    const [x, y, blur, spread, shadow] = shape['card-elevation'];
    const groups = {
      colour,
      type: {
        ...type,
        'display-family': fontStack(type['display-family']),
        'body-family': fontStack(type['body-family']),
        tracking: `${type.tracking}em`,
        case: type.case === 'upper' ? 'uppercase' : 'none',
      },
      shape: {
        radius: pixelsToCss(shape.radius),
        'border-width': pixelsToCss(shape['border-width']),
        'card-elevation': `${[x, y, blur, spread].map(pixelsToCss).join(' ')} ${shadow}`,
      },
      density: {
        'grid-gap': pixelsToCss(density['grid-gap']),
        'card-padding': pixelsToCss(density['card-padding']),
        'listing-columns': density['listing-columns'],
      },
      motion: {
        'duration-scale': motion['duration-scale'],
        easing: `cubic-bezier(${motion.easing.join(', ')})`,
        'hover-style': motion['hover-style'],
      },
      art: { palette: art.palette.join(', '), pattern: art.pattern },
    };
    const declarations = Object.entries(groups).flatMap(([group, tokens]) =>
      Object.entries(tokens).map(([name, value]) => `  --prism-${group}-${name}: ${value};`),
    );
    return [`[data-brand="${brand}"] {`, ...declarations, '}'].join('\n');
  });
  return `/* Generated from src/themes/*.json. */\n${blocks.join('\n\n')}\n`;
}
