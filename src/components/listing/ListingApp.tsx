'use client';

// Interactive listing (slice 6, tier A). Server-renders identically to the no-JS page (forms
// still submit as GET without JS), then takes over: every filter change updates the URL (the URL
// is the state, SPEC A6) and asks SearchClient for results (worker once the index is loaded,
// /api/search before that). Result count is announced politely; reduced motion disables FLIP.

import Link from 'next/link';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import type { Brand } from '@/lib/catalogue/brands';
import { ProductCard } from '@/components/ProductCard';
import { SearchClient } from '@/search/client';
import { FACETS, PAGE_SIZE, type Facet, type SearchQuery, type SearchResult } from '@/search/types';
import { listingHref, listingSearchEntries, parseListingSearch } from '@/search/url';

const FACET_LABEL: Record<Facet, string> = { colour: 'Colour', material: 'Material', size: 'Size' };
const SORT_LABEL = {
  popular: 'Most popular',
  price: 'Price, low to high',
  'price-desc': 'Price, high to low',
  rating: 'Highest rated',
} as const;
const FLIP_LIMIT = 24;

type Props = {
  brand: Brand;
  category: string;
  path: string;
  categories: { href: string; label: string }[];
  initialQuery: SearchQuery;
  initialResult: SearchResult;
};

const dollars = (cents: number | undefined) => (cents === undefined ? '' : (cents / 100).toFixed(2));
function parseDollars(text: string): number | undefined | null {
  const t = text.trim();
  if (t === '') return undefined;
  if (!/^(?:\d+|\d*\.\d\d?)$/.test(t) || t.length > 11) return null; // invalid: keep previous
  const [d = '', c = ''] = t.split('.');
  const total = Number(d) * 100 + Number(c.padEnd(2, '0'));
  return total <= 2_147_483_647 ? total : null;
}

function reducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function ListingApp({ brand, category, path, categories, initialQuery, initialResult }: Props) {
  const [query, setQuery] = useState(initialQuery);
  const [result, setResult] = useState(initialResult);
  const [busy, setBusy] = useState(false);
  const [priceText, setPriceText] = useState({ min: dollars(initialQuery.min), max: dollars(initialQuery.max) });
  const client = useRef<SearchClient | null>(null);
  const seq = useRef(0);
  const gridRef = useRef<HTMLDivElement>(null);
  const before = useRef<Map<string, DOMRect> | null>(null);
  const priceTimer = useRef<number | undefined>(undefined);
  const sheetRef = useRef<HTMLDialogElement>(null);

  // One SearchClient per brand; start loading the index after LCP (idle) or on first interaction.
  useEffect(() => {
    const c = new SearchClient(brand);
    client.current = c;
    let idle: number | undefined;
    const warm = () => c.warm();
    const schedule = () => {
      idle =
        typeof window.requestIdleCallback === 'function'
          ? window.requestIdleCallback(warm, { timeout: 3000 })
          : window.setTimeout(warm, 1500);
    };
    if (document.readyState === 'complete') schedule();
    else window.addEventListener('load', schedule, { once: true });
    return () => {
      window.removeEventListener('load', schedule);
      if (idle !== undefined) {
        if (typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(idle);
        window.clearTimeout(idle);
      }
      c.dispose();
      client.current = null;
    };
  }, [brand]);

  const run = useCallback(
    async (next: SearchQuery, history: 'push' | 'replace' | 'none') => {
      setQuery(next);
      if (history !== 'none') {
        const href = listingHref(path, next);
        if (history === 'push') window.history.pushState(null, '', href);
        else window.history.replaceState(null, '', href);
      }
      const c = client.current;
      if (!c) return;
      c.warm();
      const mine = ++seq.current;
      setBusy(true);
      const answer = await c.search(next);
      if (mine !== seq.current || !answer) return; // superseded: a newer query owns the UI
      // Snapshot card positions for FLIP before React commits the new grid.
      if (!reducedMotion() && gridRef.current) {
        const map = new Map<string, DOMRect>();
        gridRef.current.querySelectorAll<HTMLElement>('[data-sku]').forEach((el, i) => {
          if (i < FLIP_LIMIT) map.set(el.dataset.sku!, el.getBoundingClientRect());
        });
        before.current = map;
      }
      setBusy(false);
      setResult(answer.result);
    },
    [path],
  );

  // Back/forward: the URL is the state.
  useEffect(() => {
    const onPop = () => {
      const parsed = parseListingSearch(window.location.search);
      const next = { ...parsed, category };
      setPriceText({ min: dollars(next.min), max: dollars(next.max) });
      void run(next, 'none');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [category, run]);

  // FLIP: animate the first cards from their old positions (skipped under reduced motion).
  useLayoutEffect(() => {
    const old = before.current;
    before.current = null;
    if (!old || !gridRef.current) return;
    gridRef.current.querySelectorAll<HTMLElement>('[data-sku]').forEach((el, i) => {
      if (i >= FLIP_LIMIT) return;
      const prev = old.get(el.dataset.sku!);
      const now = el.getBoundingClientRect();
      const keyframes = prev
        ? [{ transform: `translate(${prev.left - now.left}px, ${prev.top - now.top}px)` }, { transform: 'none' }]
        : [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }];
      el.animate(keyframes, { duration: 220, easing: 'cubic-bezier(0.2, 0, 0.2, 1)' });
    });
  }, [result]);

  const update = (patch: Partial<SearchQuery>, history: 'push' | 'replace' = 'push') =>
    void run({ ...query, ...patch, page: patch.page ?? 1 }, history);

  const toggle = (facet: Facet, value: string, on: boolean) => {
    const current = query[facet];
    update({ [facet]: on ? [...current, value] : current.filter((v) => v !== value) });
  };

  const onPrice = (which: 'min' | 'max', text: string) => {
    setPriceText((p) => ({ ...p, [which]: text }));
    const cents = parseDollars(text);
    if (cents === null) return;
    window.clearTimeout(priceTimer.current);
    priceTimer.current = window.setTimeout(() => update({ [which]: cents }, 'replace'), 300);
  };

  const prevent = (e: FormEvent) => e.preventDefault();
  const lastPage = Math.max(1, Math.ceil(result.total / PAGE_SIZE));
  const goPage = (page: number) => {
    void run({ ...query, page }, 'push');
    document.getElementById('results-title')?.scrollIntoView({ block: 'start' });
  };

  const fields = (idPrefix: string) => (
    <>
      <nav className="category-links" aria-label="Collections">
        {categories.map(({ href, label }) => (
          <Link key={href} href={href} aria-current={href === path ? 'page' : undefined}>
            {label}
          </Link>
        ))}
      </nav>
      <form action={path} className="filter-form" onSubmit={prevent}>
        <input type="hidden" name="q" value={query.q} />
        <input type="hidden" name="sort" value={query.sort} />
        <fieldset>
          <legend>Price range</legend>
          <div className="price-fields">
            {(['min', 'max'] as const).map((which) => (
              <label key={which}>
                {which === 'min' ? 'Min USD' : 'Max USD'}
                <input
                  type="text"
                  inputMode="decimal"
                  name={which}
                  autoComplete="off"
                  value={priceText[which]}
                  onChange={(e) => onPrice(which, e.target.value)}
                  aria-invalid={parseDollars(priceText[which]) === null || undefined}
                />
              </label>
            ))}
          </div>
        </fieldset>
        {FACETS.map((facet) => (
          <fieldset key={facet}>
            <legend>{FACET_LABEL[facet]}</legend>
            {result.facets[facet].map(({ value, count }) => {
              const checked = query[facet].includes(value);
              const id = `${idPrefix}-${facet}-${value.replace(/[^a-z0-9]/gi, '-')}`;
              return (
                <label className="check" key={value} htmlFor={id}>
                  <input
                    id={id}
                    type="checkbox"
                    name={facet}
                    value={value}
                    checked={checked}
                    disabled={count === 0 && !checked}
                    onChange={(e) => toggle(facet, value, e.target.checked)}
                  />{' '}
                  {value} <span className="facet-count">({count.toLocaleString('en-US')})</span>
                </label>
              );
            })}
          </fieldset>
        ))}
        <label className="check">
          <input
            type="checkbox"
            name="stock"
            value="1"
            checked={query.stock}
            onChange={(e) => update({ stock: e.target.checked })}
          />{' '}
          In stock only
        </label>
        <label className="stack">
          Minimum rating
          <select
            name="rating"
            value={query.rating === undefined ? '' : String(query.rating / 10)}
            onChange={(e) => update({ rating: e.target.value ? Number(e.target.value) * 10 : undefined })}
          >
            <option value="">Any rating</option>
            <option value="3">3 stars</option>
            <option value="4">4 stars</option>
            <option value="5">5 stars</option>
          </select>
        </label>
        <div className="actions">
          <noscript>
            <button className="button" type="submit">
              Apply filters
            </button>
          </noscript>
          <Link
            href={path}
            onClick={(e) => {
              e.preventDefault();
              setPriceText({ min: '', max: '' });
              update({ q: '', colour: [], material: [], size: [], min: undefined, max: undefined, stock: false, rating: undefined });
            }}
          >
            Clear all
          </Link>
        </div>
      </form>
    </>
  );

  return (
    <div className="listing-layout">
      <aside className="facet-rail" aria-label="Listing filters">
        <h2>Filters</h2>
        {fields('rail')}
      </aside>
      <div className="facet-mobile">
        <button className="button button-secondary" type="button" onClick={() => sheetRef.current?.showModal()}>
          Filters
        </button>
        {/* Native modal dialog: focus is trapped and Esc closes it. */}
        <dialog ref={sheetRef} id="listing-filters" className="facet-sheet" aria-labelledby="sheet-title">
          <div className="sheet-header">
            <h2 id="sheet-title">Filters</h2>
            <form method="dialog">
              <button className="button button-secondary">Show {result.total.toLocaleString('en-US')} results</button>
            </form>
          </div>
          {fields('sheet')}
        </dialog>
      </div>
      <section aria-labelledby="results-title">
        <form action={path} className="listing-search" role="search" onSubmit={prevent}>
          {/* Carry the other filters when the form is submitted without JS. */}
          {listingSearchEntries(query)
            .filter(([name]) => name !== 'q' && name !== 'sort' && name !== 'page')
            .map(([name, value]) => (
              <input key={`${name}:${value}`} type="hidden" name={name} value={value} />
            ))}
          <label className="stack">
            Search this collection
            <input
              type="search"
              name="q"
              value={query.q}
              maxLength={120}
              placeholder="Name, material or SKU"
              autoComplete="off"
              onChange={(e) => update({ q: e.target.value }, 'replace')}
            />
          </label>
          <label className="stack">
            Sort by
            <select name="sort" value={query.sort} onChange={(e) => update({ sort: e.target.value as SearchQuery['sort'] })}>
              {Object.entries(SORT_LABEL).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <noscript>
            <button className="button" type="submit">
              Search
            </button>
          </noscript>
        </form>
        <h2 className="listing-count" id="results-title" aria-live="polite" aria-atomic="true">
          {result.total.toLocaleString('en-US')} {result.total === 1 ? 'result' : 'results'}
        </h2>
        <div ref={gridRef} aria-busy={busy || undefined}>
          {result.items.length ? (
            <div className="listing-grid">
              {result.items.map((item) => (
                <ProductCard key={item.sku} item={item} />
              ))}
            </div>
          ) : (
            <p className="empty-state">No matching products. Try another search or clear the filters.</p>
          )}
        </div>
        {lastPage > 1 && (
          <nav className="pagination actions" aria-label="Result pages">
            {query.page > 1 && (
              <a
                className="button button-secondary"
                href={listingHref(path, { ...query, page: query.page - 1 })}
                rel="prev"
                onClick={(e) => {
                  e.preventDefault();
                  goPage(query.page - 1);
                }}
              >
                Previous
              </a>
            )}
            <span>
              Page {Math.min(query.page, lastPage)} of {lastPage}
            </span>
            {query.page < lastPage && (
              <a
                className="button button-secondary"
                href={listingHref(path, { ...query, page: query.page + 1 })}
                rel="next"
                onClick={(e) => {
                  e.preventDefault();
                  goPage(query.page + 1);
                }}
              >
                Next
              </a>
            )}
          </nav>
        )}
      </section>
    </div>
  );
}
