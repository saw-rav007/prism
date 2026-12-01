// URL <-> SearchQuery for the client, without zod (keeps it out of the client bundle).
// Must behave exactly like readListingParams / listingEntries in src/lib/catalogue/query.ts
// (checked by url.test.ts on random inputs). The URL is the state (SPEC A6).
import { FACETS, SORTS, type SearchQuery, type Sort } from './types';

type ListingQuery = Omit<SearchQuery, 'category'>;

const PRINTABLE = /^[\x20-\x7e]+$/;
const PRICE = /^(?:\d+|\d*\.\d\d?)$/;
const PAGE = /^[1-9]\d{0,5}$/;

function single(params: URLSearchParams, key: string): string | undefined {
  const all = params.getAll(key);
  return all.length === 1 ? all[0] : undefined; // repeated scalars are invalid -> default
}

function cents(value: string | undefined): number | undefined {
  if (value === undefined || value.length > 11 || !PRICE.test(value)) return undefined;
  const [dollars = '', fraction = ''] = value.split('.');
  const total = Number(dollars) * 100 + Number(fraction.padEnd(2, '0'));
  return total <= 2_147_483_647 ? total : undefined;
}

function facet(params: URLSearchParams, key: string): string[] {
  const values = params.getAll(key).map((v) => v.trim());
  if (values.length > 30 || values.some((v) => v.length < 1 || v.length > 80 || !PRINTABLE.test(v))) return [];
  return [...new Set(values)];
}

export function parseListingSearch(search: string | URLSearchParams): ListingQuery {
  const params = typeof search === 'string' ? new URLSearchParams(search) : search;
  const q = single(params, 'q')?.trim();
  const sort = single(params, 'sort');
  const page = single(params, 'page');
  const rating = single(params, 'rating');
  return {
    q: q !== undefined && q.length <= 120 ? q : '',
    sort: sort !== undefined && (SORTS as readonly string[]).includes(sort) ? (sort as Sort) : 'popular',
    page: page !== undefined && PAGE.test(page) ? Number(page) : 1,
    colour: facet(params, 'colour'),
    material: facet(params, 'material'),
    size: facet(params, 'size'),
    min: cents(single(params, 'min')),
    max: cents(single(params, 'max')),
    stock: single(params, 'stock') === '1',
    rating: rating === '3' || rating === '4' || rating === '5' ? Number(rating) * 10 : undefined,
  };
}

export function listingSearchEntries(query: ListingQuery): [string, string][] {
  const entries: [string, string][] = [];
  if (query.q) entries.push(['q', query.q]);
  if (query.sort !== 'popular') entries.push(['sort', query.sort]);
  for (const key of FACETS) for (const value of query[key]) entries.push([key, value]);
  if (query.min !== undefined) entries.push(['min', (query.min / 100).toFixed(2)]);
  if (query.max !== undefined) entries.push(['max', (query.max / 100).toFixed(2)]);
  if (query.stock) entries.push(['stock', '1']);
  if (query.rating !== undefined) entries.push(['rating', String(query.rating / 10)]);
  if (query.page > 1) entries.push(['page', String(query.page)]);
  return entries;
}

export function listingHref(path: string, query: ListingQuery): string {
  const search = new URLSearchParams(listingSearchEntries(query)).toString();
  return search ? `${path}?${search}` : path;
}
