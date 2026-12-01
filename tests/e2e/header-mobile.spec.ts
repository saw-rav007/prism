import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 375, height: 812 } });

test('header fits on one row at 375px and keeps every control reachable', async ({ page }) => {
  await page.goto('/fern-and-flint');
  const header = page.locator('.site-header');
  const boxes = await header.locator('a').evaluateAll((links) =>
    links.map((link) => {
      const { top, height, left, right } = link.getBoundingClientRect();
      return { centre: top + height / 2, left, right };
    }),
  );
  expect(boxes.length).toBeGreaterThanOrEqual(5); // wordmark, three brands, cart
  const first = boxes[0]!.centre;
  for (const box of boxes) expect(Math.abs(box.centre - first)).toBeLessThan(4);
  for (const box of boxes) expect(box.right).toBeLessThanOrEqual(375);
  const doc = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(doc).toBeLessThanOrEqual(375);

  await expect(header.getByRole('link', { name: 'Cart' })).toBeVisible();
  await header.getByRole('link', { name: 'Cart' }).focus();
  await expect(header.getByRole('link', { name: 'Cart' })).toBeFocused();
  await expect(page.getByRole('link', { name: 'Performance proof' })).toHaveCount(1);
});
