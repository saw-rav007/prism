import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { compileThemes, parseTheme } from './compiler';
import fernAndFlint from './fern-and-flint.json';
import nocturne from './nocturne.json';
import paloma from './paloma.json';

const themes = { 'fern-and-flint': fernAndFlint, nocturne, paloma };

test('compiles all token groups under each brand selector with the correct CSS values', () => {
  const css = compileThemes(themes);
  const blocks = [...css.matchAll(/\[data-brand="([^"]+)"\] \{([^}]+)\}/g)];
  expect(blocks.map((block) => block[1])).toEqual(Object.keys(themes));
  for (const [, , body] of blocks) {
    expect(body?.match(/^  --prism-[a-z-]+:/gm)).toHaveLength(26);
  }
  expect(blocks[0]?.[2]).toContain('--prism-shape-radius: 0px;');
  expect(blocks[0]?.[2]).toContain('--prism-art-pattern: topographic;');
  expect(blocks[1]?.[2]).toContain('--prism-shape-radius: 6px;');
  expect(blocks[1]?.[2]).toContain('--prism-type-case: uppercase;');
  expect(blocks[1]?.[2]).toContain('--prism-type-tracking: -0.045em;');
  expect(blocks[1]?.[2]).toContain('--prism-motion-easing: cubic-bezier(0.2, 0, 0.2, 1);');
  expect(blocks[2]?.[2]).toContain('--prism-shape-radius: 20px;');
  expect(blocks[2]?.[2]).toContain(
    '--prism-type-display-family: var(--prism-font-readex-pro), sans-serif;',
  );
  expect(blocks[2]?.[2]).toContain('--prism-art-pattern: glaze;');
  expect(compileThemes({ paloma, nocturne, 'fern-and-flint': fernAndFlint })).toBe(css);
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  const generatedCss = readFileSync(new URL('../styles/themes.css', import.meta.url), 'utf8');
  expect(generatedCss.replaceAll('\r\n', '\n')).toBe(css);
});

test('rejects absent brands, extra tokens, and invalid CSS inputs', () => {
  expect(() => compileThemes({ paloma, nocturne })).toThrow();
  expect(() => parseTheme({ ...paloma, unexpected: true })).toThrow();
  expect(() => parseTheme({ ...paloma, shape: { ...paloma.shape, radius: 42 } })).toThrow();
  expect(() =>
    parseTheme({ ...paloma, type: { ...paloma.type, 'body-family': ['red; color: red'] } }),
  ).toThrow();
});

function luminance(hex: string) {
  const channels = [1, 3, 5].map((start) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return channels[0]! * 0.2126 + channels[1]! * 0.7152 + channels[2]! * 0.0722;
}

function contrast(a: string, b: string) {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

describe.each(Object.entries(themes))('%s palette', (_, theme) => {
  test('meets contrast thresholds for text and focus tokens on their intended surfaces', () => {
    const { colour } = parseTheme(theme);
    for (const background of [colour.bg, colour.surface]) {
      for (const foreground of [colour.ink, colour.muted, colour.accent, colour.sale]) {
        expect(contrast(foreground, background)).toBeGreaterThanOrEqual(4.5);
      }
      expect(contrast(colour.focus, background)).toBeGreaterThanOrEqual(3);
    }
    expect(contrast(colour.accent, colour['accent-ink'])).toBeGreaterThanOrEqual(4.5);
  });
});
