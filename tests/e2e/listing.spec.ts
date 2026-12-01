import { expect, test, type Page } from '@playwright/test';

const listing = '/fern-and-flint/c/packs';
const moss = (page: Page) =>
  page.getByRole('complementary', { name: 'Listing filters' }).getByRole('checkbox', { name: /^moss\b/ });
const results = (page: Page) => page.locator('#results-title[aria-live="polite"]');
const cards = (page: Page) => page.locator('.listing-grid [data-sku]');
const skus = (page: Page) => cards(page).evaluateAll((items) => items.map((item) => item.getAttribute('data-sku')));

async function openListing(page: Page) {
  await page.goto(listing);
  // The GET submit is visible during SSR and hidden only after hydration.
  await expect(page.locator('.facet-rail button[type="submit"]')).toHaveClass(/visually-hidden-js/);
  await expect(cards(page).first()).toBeVisible();
}

test('facet results are shareable and browser history restores the grid', async ({ page }) => {
  await openListing(page);
  const initialCount = (await results(page).innerText()).trim();
  const initialSkus = await skus(page);

  const facetLabel = await moss(page).evaluate((input: HTMLInputElement) => input.labels?.[0]?.textContent);
  const facetCount = facetLabel?.match(/\(([\d,]+)\)/)?.[1];
  expect(facetCount).toBeTruthy();
  const filteredCount = `${facetCount} ${facetCount === '1' ? 'result' : 'results'}`;
  expect(filteredCount).not.toBe(initialCount);

  await moss(page).check();
  await expect(page).toHaveURL(`${listing}?colour=moss`);
  await expect(results(page)).toContainText(filteredCount);
  await expect.poll(() => skus(page)).not.toEqual(initialSkus);
  await expect(cards(page).first()).toBeVisible();
  const filteredSkus = await skus(page);
  for (const colour of await cards(page).locator('.card-copy .muted').filter({ hasText: /·/ }).allTextContents()) {
    expect(colour.trim()).toMatch(/^moss\b/);
  }

  await page.goBack();
  await expect(page).toHaveURL(listing);
  await expect(moss(page)).not.toBeChecked();
  await expect(results(page)).toContainText(initialCount);
  await expect.poll(() => skus(page)).toEqual(initialSkus);

  await page.goForward();
  await expect(page).toHaveURL(`${listing}?colour=moss`);
  await expect(moss(page)).toBeChecked();
  await expect(results(page)).toContainText(filteredCount);
  await expect.poll(() => skus(page)).toEqual(filteredSkus);

  await page.reload();
  await expect(moss(page)).toBeChecked();
  await expect(results(page)).toHaveText(filteredCount);
  await expect.poll(() => skus(page)).toEqual(filteredSkus);
  await expect(page.locator('.facet-rail button[type="submit"]')).toHaveClass(/visually-hidden-js/);
  await page.getByRole('link', { name: 'Clear all' }).click();
  await expect(page).toHaveURL(listing);
  await expect(moss(page)).not.toBeChecked();
  await expect(results(page)).toContainText(initialCount);
  await expect.poll(() => skus(page)).toEqual(initialSkus);
});

test('search announces the result, clear restores it, and sort persists through pagination', async ({ page }) => {
  await openListing(page);
  const initialCount = (await results(page).innerText()).trim();
  const initialSkus = await skus(page);
  const sku = initialSkus[0]!;
  const search = page.getByRole('searchbox', { name: 'Search this collection' });

  await search.fill(sku);
  await expect(page).toHaveURL(`${listing}?q=${sku}`);
  await expect(results(page)).toContainText('1 result');
  await expect.poll(() => skus(page)).toEqual([sku]);

  await page.getByRole('link', { name: 'Clear all' }).click();
  await expect(page).toHaveURL(listing);
  await expect(search).toHaveValue('');
  await expect(results(page)).toContainText(initialCount);
  await expect.poll(() => skus(page)).toEqual(initialSkus);

  await page.getByLabel('Sort by').selectOption('price');
  await expect(page).toHaveURL(`${listing}?sort=price`);
  await expect.poll(() => skus(page)).not.toEqual(initialSkus);
  const prices = async () =>
    (await cards(page).locator('.card-price').allTextContents()).map((price) => Number(price.replace(/[^\d.]/g, '')));
  const sortedSkus = await skus(page);
  const sortedPrices = await prices();
  expect(sortedPrices).toEqual([...sortedPrices].sort((a, b) => a - b));

  const pagination = page.getByRole('navigation', { name: 'Result pages' });
  await pagination.getByRole('link', { name: 'Next' }).click();
  await expect(page).toHaveURL(`${listing}?sort=price&page=2`);
  await expect(pagination).toContainText('Page 2 of');
  expect(await skus(page)).toHaveLength(sortedSkus.length);
  expect((await skus(page)).filter((id) => sortedSkus.includes(id))).toEqual([]);
  expect((await prices())[0]).toBeGreaterThanOrEqual(sortedPrices.at(-1)!);
  await pagination.getByRole('link', { name: 'Previous' }).click();
  await expect(page).toHaveURL(`${listing}?sort=price`);
  await expect.poll(() => skus(page)).toEqual(sortedSkus);
});

test('a facet can be reached by Tab and toggled by Space', async ({ page }) => {
  await openListing(page);
  const filters = page.getByRole('complementary', { name: 'Listing filters' });
  await filters.getByRole('textbox', { name: 'Max USD' }).focus();
  await page.keyboard.press('Tab');
  const firstColour = filters.getByRole('group', { name: 'Colour' }).getByRole('checkbox').first();
  await expect(firstColour).toBeFocused();
  const colour = await firstColour.getAttribute('value');
  expect(colour).toBeTruthy();
  await page.keyboard.press('Space');
  await expect(firstColour).toBeChecked();
  await expect(page).toHaveURL(`${listing}?${new URLSearchParams({ colour: colour! })}`);
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('the listing GET form filters server-rendered cards', async ({ page }) => {
    await page.goto(listing);
    const initialCount = await results(page).innerText();
    const initialSkus = await skus(page);
    expect(initialSkus.length).toBeGreaterThan(0);
    await moss(page).check();
    const submitted = page.waitForRequest((request) => request.isNavigationRequest() && request.method() === 'GET');
    await page.getByRole('button', { name: 'Apply filters' }).click();
    const request = await submitted;
    expect(new URL(request.url()).searchParams.getAll('colour')).toEqual(['moss']);
    await expect(moss(page)).toBeChecked();
    await expect(results(page)).not.toHaveText(initialCount);
    await expect(cards(page).first()).toBeVisible();
    expect(await skus(page)).not.toEqual(initialSkus);
    await expect(cards(page).locator('.card-copy .muted').first()).toContainText('moss');
  });
});

test.describe('mobile filters', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('the filter dialog opens and Escape returns focus to the trigger', async ({ page }) => {
    await openListing(page);
    const trigger = page.getByRole('button', { name: 'Filters', exact: true });
    const dialog = page.getByRole('dialog', { name: 'Filters' });
    await trigger.press('Enter');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Show results' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
  });
});
