import { expect, test, type Page } from '@playwright/test';

const listing = '/fern-and-flint/c/packs';

declare global {
  interface Window {
    prismReadBrandCls: () => number;
    prismAnimations: string[];
  }
}

async function settlePaint(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });
}

test('switching between all three brands keeps the document and CLS below 0.05', async ({ page }) => {
  await page.goto(listing);
  await expect(page.locator('.facet-rail button[type="submit"]')).toHaveClass(/visually-hidden-js/);
  await settlePaint(page);
  const originalTimeOrigin = await page.evaluate(() => performance.timeOrigin);
  const brandStore = page.locator('.store[data-brand]');
  const brandNav = page.getByRole('navigation', { name: 'Brands' });
  const background = () => brandStore.evaluate((store) => getComputedStyle(store).getPropertyValue('--prism-colour-bg'));
  const backgrounds = new Set([await background()]);

  await page.evaluate(() => {
    type LayoutShift = PerformanceEntry & { value: number; hadRecentInput: boolean };
    const entries: LayoutShift[] = [];
    const observer = new PerformanceObserver((list) => entries.push(...(list.getEntries() as LayoutShift[])));
    observer.observe({ type: 'layout-shift' });
    window.prismReadBrandCls = () => {
      entries.push(...(observer.takeRecords() as LayoutShift[]));
      let max = 0;
      let score = 0;
      let start = -Infinity;
      let previous = -Infinity;
      for (const entry of entries.splice(0)) {
        if (entry.hadRecentInput) continue;
        if (entry.startTime - previous >= 1000 || entry.startTime - start >= 5000) {
          score = 0;
          start = entry.startTime;
        }
        score += entry.value;
        previous = entry.startTime;
        max = Math.max(max, score);
      }
      return max;
    };
  });

  for (const [slug, name] of [
    ['nocturne', 'Nocturne'],
    ['paloma', 'Paloma'],
    ['fern-and-flint', 'Fern & Flint'],
  ] as const) {
    await brandNav.getByRole('link', { name, exact: true }).click();
    await expect(page).toHaveURL(`/${slug}`);
    await expect(brandStore).toHaveAttribute('data-brand', slug);
    await expect(brandNav.getByRole('link', { name, exact: true })).toHaveAttribute('aria-current', 'true');
    await settlePaint(page);
    expect(await page.evaluate(() => performance.timeOrigin)).toBe(originalTimeOrigin);
    const cls = await page.evaluate(() => window.prismReadBrandCls());
    expect(cls, `CLS while switching to ${name}`).toBeLessThan(0.05);
    backgrounds.add(await background());
  }
  expect(backgrounds.size).toBe(3);
});

test.describe('reduced motion', () => {
  test('faceting and product navigation work without animations', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(() => {
      const animations: string[] = [];
      window.prismAnimations = animations;
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (...args: Parameters<Element['animate']>) {
        animations.push('Web Animations API');
        return animate.apply(this, args);
      };
      for (const event of ['animationstart', 'transitionrun']) {
        document.addEventListener(event, () => animations.push(event), true);
      }
    });
    await page.goto(listing);
    await expect(page.locator('.facet-rail button[type="submit"]')).toHaveClass(/visually-hidden-js/);
    const count = page.locator('#results-title');
    const initial = await count.innerText();
    await page.getByRole('checkbox', { name: /^moss\b/ }).check();
    await expect(page).toHaveURL(`${listing}?colour=moss`);
    await expect(count).not.toHaveText(initial);
    await expect(page.locator('.card-copy .muted').first()).toContainText('moss');
    const animationLog = () => page.evaluate(() => window.prismAnimations);
    await settlePaint(page);
    expect(await animationLog()).toEqual([]);
    const card = page.locator('.listing-grid article').first().getByRole('link');
    const href = await card.getAttribute('href');
    expect(href).toBeTruthy();
    await card.click();
    await expect(page).toHaveURL(href!);
    await expect(page.locator('#product-title')).toBeVisible();
    await settlePaint(page);
    expect(await animationLog()).toEqual([]);
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  });
});
