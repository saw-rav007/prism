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
  addTransitionType,
  createRef,
  memo,
  PureComponent,
  startTransition,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import type { Brand } from '@/lib/catalogue/brands';
import type { SearchClient } from '@/search/client';
import { FACETS, PAGE_SIZE, type Facet, type SearchQuery, type SearchResult } from '@/search/types';
import { listingHref, listingSearchEntries, parseListingSearch } from '@/search/url';

const FACET_LABEL: Record<Facet, string> = { colour: 'Colour', material: 'Material', size: 'Size' };
const SORT_LABEL = {
  popular: 'Most popular',
  price: 'Price, low to high',
  'price-desc': 'Price, high to low',
  rating: 'Highest rated',
} as const;
const PRICE_DELAY_MS = 300;

type Props = {
  brand: Brand;
  category: string;
  path: string;
  categories: { href: string; label: string }[];
  initialQuery: SearchQuery;
  initialResult: Pick<SearchResult, 'total' | 'facets'>;
  children: ReactNode;
};

type Motion = typeof import('./gridMotion');
type Sheet = typeof import('./FilterSheet').FilterSheet;
type Shown = {
  query: SearchQuery;
  result: SearchResult;
  Grid: typeof import('./ClientGrid').ClientGrid;
  motion: Motion | undefined;
  alternateStatus: boolean;
};
type SearchState = { request: number; busy: boolean; failed: boolean; shown: Shown | null };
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

const motionQuery = '(prefers-reduced-motion: reduce)';
// Runs fn in a task after the next frame has been presented (rAF fires before paint; the
// MessageChannel task runs after it). Falls back to a timeout when the tab is hidden (no rAF).
function afterNextPaint(fn: () => void) {
  let done = false;
  const run = () => {
    if (done) return;
    done = true;
    fn();
  };
  const channel = new MessageChannel();
  channel.port1.onmessage = run;
  requestAnimationFrame(() => channel.port2.postMessage(null));
  window.setTimeout(run, 100);
}
const plainClick = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
const noopSubscribe = () => () => {};
const numberFormat = new Intl.NumberFormat('en-US');
const countText = (n: number) => `${numberFormat.format(n)} ${n === 1 ? 'result' : 'results'}`;

type FacetGroupProps = {
  facet: Facet;
  idPrefix: string;
  options: SearchResult['facets'][Facet];
  selected: string[];
  onToggle: (facet: Facet, value: string, on: boolean) => void;
};
const FacetGroup = memo(function FacetGroup({ facet, idPrefix, options, selected, onToggle }: FacetGroupProps) {
  return (
    <fieldset>
      <legend>{FACET_LABEL[facet]}</legend>
      {options.map(({ value, count }) => {
        const id = `${idPrefix}-${facet}-${value.replace(/[^a-z0-9]/gi, '-')}`;
        // Zero-count options stay operable: their count depends on the other filters.
        return (
          <label className="check" key={value} htmlFor={id}>
            <input
              id={id}
              type="checkbox"
              name={facet}
              value={value}
              checked={selected.includes(value)}
              onChange={(e) => onToggle(facet, value, e.target.checked)}
            />{' '}
            {value} <span className="facet-count">({numberFormat.format(count)})</span>
          </label>
        );
      })}
    </fieldset>
  );
});

class GridSlot extends PureComponent<{ shown: Shown | null; busy: boolean; children: ReactNode }> {
  private readonly root = createRef<HTMLDivElement>();

  // Read the previous positions at commit so an interrupted transition can't leave a stale snapshot.
  getSnapshotBeforeUpdate(previous: Readonly<typeof this.props>) {
    const { shown } = this.props;
    const root = this.root.current;
    return root && shown !== previous.shown ? (shown?.motion?.snapshot(root) ?? null) : null;
  }

  componentDidUpdate(_previous: Readonly<typeof this.props>, _state: unknown, before: ReturnType<Motion['snapshot']>) {
    if (before && this.root.current) this.props.shown?.motion?.play(this.root.current, before);
  }

  render() {
    const { busy, shown, children } = this.props;
    return (
      <div ref={this.root} aria-busy={busy || undefined}>
        {shown ? <shown.Grid items={shown.result.items} /> : children}
      </div>
    );
  }
}

export function ListingApp({ brand, category, path, categories, initialQuery, initialResult, children }: Props) {
  const [query, setQueryState] = useState(initialQuery); // what the controls show
  const [{ busy, failed, shown }, setSearchState] = useState<SearchState>({
    request: 0,
    busy: false,
    failed: false,
    shown: null,
  });
  // false during SSR and hydration, true afterwards (no setState-in-effect).
  const hydrated = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const [priceText, setPriceText] = useState({ min: dollars(initialQuery.min), max: dollars(initialQuery.max) });
  const [Sheet, setSheet] = useState<Sheet | null>(null);
  const [sheetLoading, setSheetLoading] = useState(false);
  const [sheetFailed, setSheetFailed] = useState(false);

  const queryRef = useRef(initialQuery);
  const priceRef = useRef(priceText);
  const editing = useRef<EditKind | null>(null);
  const loadClient = useRef<(() => Promise<SearchClient | null>) | null>(null);
  const seq = useRef(0);
  const pendingCommit = useRef(0); // only the latest commit in a frame starts a search
  const clientGrid = useRef(false); // client cards have replaced the server-rendered slot
  const priceTimer = useRef<number | undefined>(undefined);
  const visibleQuery = shown?.query ?? initialQuery;
  const visibleResult = shown?.result ?? initialResult;
  const status = failed
    ? 'Could not update the results. Try again.'
    : countText(visibleResult.total) + (shown?.alternateStatus ? '\u200B' : '');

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
    let disposed = false;
    let client: SearchClient | undefined;
    let pending: Promise<SearchClient | null> | undefined;
    const load = () => {
      pending ??= import('@/search/client')
        .then(({ SearchClient }) => {
          if (disposed) return null;
          client = new SearchClient(brand);
          return client;
        })
        .catch((error: unknown) => {
          pending = undefined;
          throw error;
        });
      return pending;
    };
    loadClient.current = load;
    let frame: number | undefined;
    let idle: number | undefined;
    const warm = () => {
      void load()
        .then((client) => {
          if (!disposed) client?.warm();
        })
        .catch(() => {
          // A subsequent interaction retries the module load.
        });
    };
    const schedule = () => {
      // Give the initial grid and display font a paint before warming in the background.
      void document.fonts.ready.then(() => {
        if (disposed) return;
        frame = window.requestAnimationFrame(() => {
          frame = window.requestAnimationFrame(() => {
            idle =
              typeof window.requestIdleCallback === 'function'
                ? window.requestIdleCallback(warm, { timeout: 3000 })
                : window.setTimeout(warm, 1500);
          });
        });
      });
    };
    if (document.readyState === 'complete') schedule();
    else window.addEventListener('load', schedule, { once: true });

    return () => {
      disposed = true;
      window.removeEventListener('load', schedule);
      if (frame !== undefined) window.cancelAnimationFrame(frame);
      if (idle !== undefined) {
        if (typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(idle);
        window.clearTimeout(idle);
      }
      window.clearTimeout(priceTimer.current);
      client?.dispose();
      loadClient.current = null;
    };
  }, [brand]);

  const search = useCallback(async (next: SearchQuery) => {
    const load = loadClient.current;
    if (!load) return;
    const mine = ++seq.current;
    const isCurrent = () => load === loadClient.current && mine === seq.current;
    setSearchState((state) => ({ ...state, request: mine, busy: true }));

    try {
      const client = await load();
      if (!client || !isCurrent()) return;
      client.warm();
      const answer = await client.search(next);
      if (!isCurrent() || !answer) return;
      if (answer.ok) {
        const [{ ClientGrid }, motion] = await Promise.all([
          import('./ClientGrid'),
          window.matchMedia(motionQuery).matches ? undefined : import('./gridMotion').catch(() => undefined),
        ]);
        if (!isCurrent()) return;

        const apply = () =>
          setSearchState((state) => {
            if (state.request !== mine) return state;
            return {
              request: mine,
              busy: false,
              failed: false,
              shown: {
                query: next,
                result: answer.result,
                Grid: ClientGrid,
                motion,
                // Alternate an invisible suffix so the live region re-announces an unchanged count.
                alternateStatus: !state.shown?.alternateStatus,
              },
            };
          });
        if (!clientGrid.current) {
          // First swap from the server-rendered cards to client cards: the same art transition
          // names unmount and remount, which React treats as shared-element pairs and answers with
          // a full-page document.startViewTransition (traced: ~150 ms of the first interaction at
          // 4x CPU throttle). Commit it as a normal update so no view transition starts.
          clientGrid.current = true;
          apply();
        } else {
          startTransition(() => {
            // Grid updates use FLIP. The named art transition still applies to navigation.
            addTransitionType('listing-results');
            apply();
          });
        }
        return;
      }
    } catch {
      // Loading the search or grid chunk can fail too. Keep the current cards and expose Retry.
    }
    if (isCurrent()) {
      setSearchState((state) => state.request === mine ? { ...state, busy: false, failed: true } : state);
    }
  }, []);

  const commit = useCallback(
    (next: SearchQuery, history: 'push' | 'replace' | 'none') => {
      if (!loadClient.current) return;
      setQuery(next);
      if (history !== 'none') {
        const href = listingHref(path, next);
        if (history === 'push') window.history.pushState(null, '', href);
        else window.history.replaceState(null, '', href);
      }
      // INP: let the browser paint the control's new state before any search or grid work.
      // Traced under 4x CPU throttle: the worker replies inside the same frame, so without this
      // yield the grid commit (render, FLIP layout reads) delayed the input's next paint ~90-160 ms.
      const ticket = ++pendingCommit.current;
      afterNextPaint(() => {
        if (ticket === pendingCommit.current) void search(next);
      });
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

  // Stable so memoised facet groups skip re-rendering when only another control changed.
  const toggle = useCallback(
    (facet: Facet, value: string, on: boolean) => {
      editing.current = null;
      const current = queryRef.current[facet];
      const next = on ? [...current, value] : current.filter((v) => v !== value);
      commit({ ...queryRef.current, [facet]: next, page: 1 }, 'push');
    },
    [commit],
  );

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
  const lastPage = Math.max(1, Math.ceil(visibleResult.total / PAGE_SIZE));
  const pageHref = (page: number) => listingHref(path, { ...visibleQuery, page });
  const goPage = (e: MouseEvent, page: number) => {
    if (!plainClick(e)) return;
    e.preventDefault();
    if (busy) return;
    editing.current = null;
    commit({ ...visibleQuery, page }, 'push');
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
          <FacetGroup
            key={facet}
            facet={facet}
            idPrefix={idPrefix}
            options={visibleResult.facets[facet]}
            selected={query[facet]}
            onToggle={toggle}
          />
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
          aria-busy={sheetLoading || undefined}
          onClick={async () => {
            if (sheetLoading) return;
            setSheetLoading(true);
            setSheetFailed(false);
            try {
              const { FilterSheet } = await import('./FilterSheet');
              setSheet(() => FilterSheet);
            } catch {
              setSheetFailed(true);
            } finally {
              setSheetLoading(false);
            }
          }}
        >
          Filters
        </button>
        {sheetFailed && <p role="status">Could not open filters. Try again.</p>}
        {Sheet && <Sheet status={status} onClose={() => setSheet(null)}>{fields('sheet')}</Sheet>}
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
        <GridSlot shown={shown} busy={busy}>{children}</GridSlot>
        {lastPage > 1 && (
          <nav className="pagination actions" aria-label="Result pages">
            {visibleQuery.page > 1 && (
              <a
                className="button button-secondary"
                href={pageHref(visibleQuery.page - 1)}
                rel="prev"
                aria-disabled={busy || undefined}
                onClick={(e) => goPage(e, visibleQuery.page - 1)}
              >
                Previous
              </a>
            )}
            <span>
              Page {Math.min(visibleQuery.page, lastPage)} of {lastPage}
            </span>
            {visibleQuery.page < lastPage && (
              <a
                className="button button-secondary"
                href={pageHref(visibleQuery.page + 1)}
                rel="next"
                aria-disabled={busy || undefined}
                onClick={(e) => goPage(e, visibleQuery.page + 1)}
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
