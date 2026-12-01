'use client';

// Interactive listing (slice 6, tier A). Server-renders identically to the no-JS page (forms
// submit as GET without JS; a <noscript> stylesheet shows the filter form on mobile), then takes
// over: every filter change updates the URL (the URL is the state, SPEC A6) and asks SearchClient
// for results (worker once the index is loaded, /api/search before that).
//
// History: discrete changes push an entry; a text edit (search box, price) pushes once when the
// edit starts and replaces while it continues, so Back returns to the state before the edit.
// All updates read the latest query from a ref, never a stale render closure.

import Link from 'next/link';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type MouseEvent,
} from 'react';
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
const PRICE_DELAY_MS = 300;

type Props = {
  brand: Brand;
  category: string;
  path: string;
  categories: { href: string; label: string }[];
  initialQuery: SearchQuery;
  initialResult: SearchResult;
};

type Shown = { query: SearchQuery; result: SearchResult };
type EditKind = 'q' | 'price';

const dollars = (cents: number | undefined) => (cents === undefined ? '' : (cents / 100).toFixed(2));
function parseDollars(text: string): number | undefined | null {
  const t = text.trim();
  if (t === '') return undefined;
  if (t.length > 11 || !/^(?:\d+|\d*\.\d\d?)$/.test(t)) return null; // invalid
  const [d = '', c = ''] = t.split('.');
  const total = Number(d) * 100 + Number(c.padEnd(2, '0'));
  return total <= 2_147_483_647 ? total : null;
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const plainClick = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
const noopSubscribe = () => () => {};
const countText = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'result' : 'results'}`;

export function ListingApp({ brand, category, path, categories, initialQuery, initialResult }: Props) {
  const [query, setQueryState] = useState(initialQuery); // what the controls show
  const [shown, setShown] = useState<Shown>({ query: initialQuery, result: initialResult }); // what the grid shows
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // false during SSR and hydration, true afterwards (no setState-in-effect).
  const hydrated = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const [status, setStatus] = useState(countText(initialResult.total));
  const [priceText, setPriceText] = useState({ min: dollars(initialQuery.min), max: dollars(initialQuery.max) });

  const queryRef = useRef(initialQuery);
  const priceRef = useRef(priceText);
  const editing = useRef<EditKind | null>(null);
  const client = useRef<SearchClient | null>(null);
  const active = useRef(true);
  const seq = useRef(0);
  const settled = useRef(0);
  const gridRef = useRef<HTMLDivElement>(null);
  const before = useRef<Map<string, DOMRect> | null>(null);
  const priceTimer = useRef<number | undefined>(undefined);
  const sheetRef = useRef<HTMLDialogElement>(null);

  const setQuery = (next: SearchQuery) => {
    queryRef.current = next;
    setQueryState(next);
  };
  const setPrice = (next: { min: string; max: string }) => {
    priceRef.current = next;
    setPriceText(next);
  };
  const cancelPrice = () => {
    window.clearTimeout(priceTimer.current);
    priceTimer.current = undefined;
  };

  // One SearchClient per brand; load the index after the page has loaded and gone idle, or on
  // the first interaction (whichever is first).
  useEffect(() => {
    active.current = true;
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

    // Stop any running card animation if the user turns on reduced motion.
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onMotion = () => {
      if (motion.matches) gridRef.current?.getAnimations({ subtree: true }).forEach((a) => a.finish());
    };
    motion.addEventListener('change', onMotion);

    return () => {
      active.current = false;
      window.removeEventListener('load', schedule);
      motion.removeEventListener('change', onMotion);
      if (idle !== undefined) {
        if (typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(idle);
        window.clearTimeout(idle);
      }
      window.clearTimeout(priceTimer.current);
      c.dispose();
      client.current = null;
    };
  }, [brand]);

  const search = useCallback(async (next: SearchQuery) => {
    const c = client.current;
    if (!c || !active.current) return;
    c.warm();
    const mine = ++seq.current;
    setBusy(true);
    const answer = await c.search(next);
    if (!active.current || mine !== seq.current || answer === null) return; // superseded
    setBusy(false);
    if (!answer.ok) {
      setFailed(true);
      setStatus('Could not update the results. Try again.');
      return;
    }
    setFailed(false);
    if (gridRef.current && !reducedMotion()) {
      const map = new Map<string, DOMRect>();
      gridRef.current.querySelectorAll<HTMLElement>('[data-sku]').forEach((el, i) => {
        if (i < FLIP_LIMIT) map.set(el.dataset.sku!, el.getBoundingClientRect());
      });
      before.current = map;
    }
    setShown({ query: next, result: answer.result });
    // Alternate an invisible suffix so the live region re-announces an unchanged count.
    settled.current++;
    setStatus(countText(answer.result.total) + (settled.current % 2 ? '​' : ''));
  }, []);

  const commit = useCallback(
    (next: SearchQuery, history: 'push' | 'replace' | 'none') => {
      if (!active.current) return;
      setQuery(next);
      if (history !== 'none') {
        const href = listingHref(path, next);
        if (history === 'push') window.history.pushState(null, '', href);
        else window.history.replaceState(null, '', href);
      }
      void search(next);
    },
    [path, search],
  );

  /** Discrete change: always a new history entry; ends any text edit. */
  const change = (patch: Partial<SearchQuery>) => {
    editing.current = null;
    commit({ ...queryRef.current, ...patch, page: patch.page ?? 1 }, 'push');
  };
  /** Text edit: push when the edit starts, replace while it continues. */
  const edit = (kind: EditKind, patch: Partial<SearchQuery>) => {
    const history = editing.current === kind ? 'replace' : 'push';
    editing.current = kind;
    commit({ ...queryRef.current, ...patch, page: 1 }, history);
  };

  // Back/forward: the URL is the state.
  useEffect(() => {
    const onPop = () => {
      cancelPrice();
      editing.current = null;
      const next = { ...parseListingSearch(window.location.search), category };
      setPrice({ min: dollars(next.min), max: dollars(next.max) });
      commit(next, 'none');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [category, commit]);

  // FLIP: animate the first cards from their old positions (skipped under reduced motion).
  useLayoutEffect(() => {
    const old = before.current;
    before.current = null;
    if (!old || !gridRef.current || reducedMotion()) return;
    const scale = Number(getComputedStyle(gridRef.current).getPropertyValue('--prism-motion-duration-scale')) || 1;
    gridRef.current.querySelectorAll<HTMLElement>('[data-sku]').forEach((el, i) => {
      if (i >= FLIP_LIMIT) return;
      const prev = old.get(el.dataset.sku!);
      const now = el.getBoundingClientRect();
      const keyframes = prev
        ? [{ transform: `translate(${prev.left - now.left}px, ${prev.top - now.top}px)` }, { transform: 'none' }]
        : [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }];
      el.animate(keyframes, { duration: 220 * scale, easing: 'cubic-bezier(0.2, 0, 0.2, 1)' });
    });
  }, [shown]);

  const toggle = (facet: Facet, value: string, on: boolean) => {
    const current = queryRef.current[facet];
    change({ [facet]: on ? [...current, value] : current.filter((v) => v !== value) });
  };

  const onPrice = (which: 'min' | 'max', text: string) => {
    const next = { ...priceRef.current, [which]: text };
    setPrice(next);
    cancelPrice();
    const min = parseDollars(next.min);
    const max = parseDollars(next.max);
    if (min === null || max === null) return; // invalid: no pending commit
    priceTimer.current = window.setTimeout(() => {
      priceTimer.current = undefined;
      edit('price', { min, max });
    }, PRICE_DELAY_MS);
  };

  const cleared = (from: SearchQuery): SearchQuery => ({
    ...from,
    q: '',
    colour: [],
    material: [],
    size: [],
    min: undefined,
    max: undefined,
    stock: false,
    rating: undefined,
    page: 1,
  });

  const prevent = (e: FormEvent) => {
    if (hydrated) e.preventDefault();
  };
  // Pagination follows what the grid shows, and pauses while a newer query is pending.
  const lastPage = Math.max(1, Math.ceil(shown.result.total / PAGE_SIZE));
  const pageHref = (page: number) => listingHref(path, { ...shown.query, page });
  const goPage = (e: MouseEvent, page: number) => {
    if (!plainClick(e)) return;
    e.preventDefault();
    if (busy) return;
    editing.current = null;
    commit({ ...shown.query, page }, 'push');
    document.getElementById('results-title')?.scrollIntoView({ block: 'start' });
  };
  const submitClass = hydrated ? 'button visually-hidden-js' : 'button';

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
            {shown.result.facets[facet].map(({ value, count }) => {
              const id = `${idPrefix}-${facet}-${value.replace(/[^a-z0-9]/gi, '-')}`;
              // Zero-count options stay operable: their count depends on the other filters.
              return (
                <label className="check" key={value} htmlFor={id}>
                  <input
                    id={id}
                    type="checkbox"
                    name={facet}
                    value={value}
                    checked={query[facet].includes(value)}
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
            onChange={(e) => change({ stock: e.target.checked })}
          />{' '}
          In stock only
        </label>
        <label className="stack">
          Minimum rating
          <select
            name="rating"
            value={query.rating === undefined ? '' : String(query.rating / 10)}
            onChange={(e) => change({ rating: e.target.value ? Number(e.target.value) * 10 : undefined })}
          >
            <option value="">Any rating</option>
            <option value="3">3 stars</option>
            <option value="4">4 stars</option>
            <option value="5">5 stars</option>
          </select>
        </label>
        <div className="actions">
          {/* Visible until hydration (and without JS); hidden once filters apply instantly. */}
          <button className={submitClass} type="submit" tabIndex={hydrated ? -1 : undefined}>
            Apply filters
          </button>
          <a
            href={listingHref(path, cleared(query))}
            onClick={(e) => {
              if (!hydrated || !plainClick(e)) return;
              e.preventDefault();
              cancelPrice();
              setPrice({ min: '', max: '' });
              change(cleared(queryRef.current));
            }}
          >
            Clear all
          </a>
        </div>
      </form>
    </>
  );

  return (
    <div className="listing-layout">
      <noscript>
        {/* Static no-JS fallback stylesheet; not part of the CSS bundle on purpose. */}
        {/* eslint-disable-next-line @next/next/no-css-tags */}
        <link rel="stylesheet" href="/nojs.css" />
      </noscript>
      <aside className="facet-rail" aria-label="Listing filters">
        <h2>Filters</h2>
        {fields('rail')}
      </aside>
      <div className="facet-mobile">
        <button
          className="button button-secondary"
          type="button"
          aria-haspopup="dialog"
          onClick={() => {
            const d = sheetRef.current;
            if (d && !d.open) d.showModal();
          }}
        >
          Filters
        </button>
        {/* Native modal dialog: focus is trapped and Esc closes it. */}
        <dialog ref={sheetRef} id="listing-filters" className="facet-sheet" aria-labelledby="sheet-title">
          <div className="sheet-header">
            <h2 id="sheet-title">Filters</h2>
            <form method="dialog">
              <button className="button button-secondary">Show results</button>
            </form>
          </div>
          <p className="sheet-status" role="status" aria-live="polite">
            {status}
          </p>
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
              onChange={(e) => edit('q', { q: e.target.value })}
              onBlur={() => {
                if (editing.current === 'q') editing.current = null;
              }}
            />
          </label>
          <label className="stack">
            Sort by
            <select name="sort" value={query.sort} onChange={(e) => change({ sort: e.target.value as SearchQuery['sort'] })}>
              {Object.entries(SORT_LABEL).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <button className={submitClass} type="submit" tabIndex={hydrated ? -1 : undefined}>
            Search
          </button>
        </form>
        <h2 className="listing-count" id="results-title" aria-live="polite" aria-atomic="true">
          {status}
        </h2>
        {failed && (
          <p className="search-error">
            <button className="button button-secondary" type="button" onClick={() => void search(queryRef.current)}>
              Retry
            </button>
          </p>
        )}
        <div ref={gridRef} aria-busy={busy || undefined}>
          {shown.result.items.length ? (
            <div className="listing-grid">
              {shown.result.items.map((item) => (
                <ProductCard key={item.sku} item={item} />
              ))}
            </div>
          ) : (
            <p className="empty-state">No matching products. Try another search or clear the filters.</p>
          )}
        </div>
        {lastPage > 1 && (
          <nav className="pagination actions" aria-label="Result pages">
            {shown.query.page > 1 && (
              <a
                className="button button-secondary"
                href={pageHref(shown.query.page - 1)}
                rel="prev"
                aria-disabled={busy || undefined}
                onClick={(e) => goPage(e, shown.query.page - 1)}
              >
                Previous
              </a>
            )}
            <span>
              Page {Math.min(shown.query.page, lastPage)} of {lastPage}
            </span>
            {shown.query.page < lastPage && (
              <a
                className="button button-secondary"
                href={pageHref(shown.query.page + 1)}
                rel="next"
                aria-disabled={busy || undefined}
                onClick={(e) => goPage(e, shown.query.page + 1)}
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
