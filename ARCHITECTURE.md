# Prism: ARCHITECTURE

Read `../CONVENTIONS.md`, `SPEC.md`, `DESIGN.md`. `[lead]` = the session writes it itself;
`[codex]` = delegate to Codex, then review.

## Shape
```
src/app/[brand]/...            Server Components; listing SSR from Postgres (first page)
src/lib/db/                    Drizzle schema (products, variants, categories, attributes), seed 10k
src/themes/*.json → build      token compiler → src/styles/themes.css                    [codex]
src/lib/art/                   deterministic SVG product-art generator                     [lead]
src/search/build-index.mjs     build step: catalogue → columnar binary index per brand    [lead]
src/search/worker.ts           Web Worker: loads index, filters, facets, sorts, text search [lead]
src/search/client.ts           URL-state ↔ worker messages, request coalescing             [lead]
src/components/listing/*       facets rail/sheet, grid, search bar (client islands)
```

## Data
Postgres (PGlite dev) holds the catalogue (source of truth, used for SSR and product pages).
Build step exports a per-brand **columnar index** to `public/index/<brand>.bin` (+ `.json` meta):
- Columns as typed arrays: `price` Uint32, `rating` Uint8 (×10), `stock` Uint16, `category`,
  `colour`, `material`, `size` as Uint8/Uint16 dictionary ids, `popularity` Uint32.
- Facet bitsets: one `Uint32Array` bitmap per facet value (10k bits = 313 words each).
- Text search: lowercase token → posting list (Uint16/Uint32 ids), prefix via sorted token array +
  binary search; titles kept as one joined string with offsets for highlighting.
Target: index ≤ 150 KB gz per brand; fetched after LCP (idle) and on first interaction at latest.

## Query engine (worker)  [lead]
Filter = AND across facets, OR within a facet → bitset ops; price range via sorted price
permutation + binary search → bitset; text → posting intersection → bitset. Facet counts:
for each facet, apply all *other* filters' bitset and popcount per value (standard disjunctive
faceting). Sort by precomputed permutations (price asc/desc, popularity, rating). Returns ids for
the visible page + counts; client renders cards from a small per-id summary table in the index.
Before the index loads, interactions go to a server route (`/api/search`) running the same
query via SQL, so nothing blocks.

## Rendering
The listing renders the first 24 results for the URL on the server and passes the grid as a slot
to the interactive controls. The slot stays visible until the first successful client result.
Product art uses fixed-aspect-ratio inline SVG. Named View Transitions connect listing and product art.

## Build slices (commit after each). Tiers per WORKFLOW §2b: [A] Opus, [B] Sonnet, [X-high/med/low] Codex; X-high first-pass review of every [A] diff
1. [X-med] Scaffold per CONVENTIONS (port 3105), schema, deterministic 10k seed (brand mix, realistic attribute distributions, integer cents, no fake reviews).
2. [X-med] Theme token compiler + three theme JSONs from DESIGN.md; [B] reviews visual identity.
3. [A] SVG product-art generator (3 pattern families) with snapshot tests.
4. [X-med] SSR pages (brand home, listing first page via SQL, product page, cart, performance) from DESIGN.md layout; [B] type/spacing polish per brand; coordinator screenshot review.
5. [A] Index builder + worker query engine + property tests vs naive filter (A5) + `/api/search` SQL fallback.
6. [A] Client: URL state, facet rail/sheet, instant search, coalescing, aria-live; View Transitions.
7. [X-med] Playwright e2e (filters, URL back/forward, theme switch no CLS, a11y/axe, reduced motion) + `inp-run.mjs` + `proof.mjs` domain metrics.
8. [B] Perf pass to budget, visual QA (375/768/1440 × 3 brands), docs.

## Decision log
- 2026-11-30: client-side columnar index in a worker + SQL fallback; generated product art (coordinator).
- 2026-12-01 (slice 5, lead): text search is a case-insensitive **substring** match per term over
  title/sku/colour/material/size (fields joined with U+0001), not token posting lists. Reason: exact
  parity with the SQL fallback's `ILIKE '%term%'`; at <= 4,000 rows per brand a linear scan is well
  inside the 50 ms budget. Revisit if a brand exceeds ~50k rows.
- 2026-12-01 (slice 5, lead): facet bitsets are derived in the worker at load time from the Uint8
  id columns instead of being shipped (smaller file). Price/rating filters are a linear pass over
  the category scope. Index measured 31-45 KB gz per brand (budget 150).
- 2026-12-01 (slice 5, lead): facet value lists and SKU tie-breaks use code-point order
  (`collate "C"` in SQL) so PGlite and Neon (en_US collation) match the worker.
- 2026-12-01 (slice 5, lead): CSP gains `worker-src 'self'` (strict-dynamic does not cover workers).
- 2026-12-01 (slice 5 review, lead): catalogue text is **printable ASCII only** (builder rejects
  anything else); search terms treat everything outside U+0021..U+007E as a separator, are
  de-duplicated and capped at 8. Makes JS and Postgres case-folding, substring matching and
  ordering identical on any collation. The index ships pre-gzipped (`/index/<brand>.idx.gz`,
  inflated in the worker with DecompressionStream), so transfer size never depends on host config.
  Header area is reserved and grown until it fits (fixes an overlap bug). Decoder validates section
  types/overlap, dictionary ids and permutations. Worker validates every query (no zod in the
  worker bundle) and serves exactly one brand. `/api/search` bounds raw size (2 KB), entries (64),
  known keys only, before parsing. Static scripts get their own CSP (worker policy).
- Accepted / deferred (slice 5 review): no index version in the URL (a reseed while a tab is open
  can serve an older snapshot until reload; demo data only changes on the nightly reset); no
  per-IP rate limit on `/api/search` (Netlify free tier; responses are cacheable 60 s); SSR returns
  404 for a page past the end while the APIs return an empty page; fallback issues 8 statements per
  cache miss (to be measured in slice 7); browser verification of A2/A3 is slice 7.
- 2026-12-01 (slice 6 review, lead): history = push for discrete changes, push-then-replace within
  one text edit (search box, price); all updates read the latest query from a ref; pending price
  edits are cancelled on Back, Clear all and unmount. Pagination follows the displayed result and
  pauses while a query is pending. Failures are distinct from supersession (error + Retry). Worker
  construction failures fall back to SQL; only the newest outstanding query is re-sent. Zero-count
  facet options stay operable. Submit buttons render until hydration (no-JS path) and a
  `<noscript>` stylesheet shows the filter form on mobile. The modal sheet has its own status.
- Deferred (slice 6 review): View Transitions use the root duration. Brand-specific duration and a
  cross-fade fallback for browsers without the API are tracked separately.
- 2026-12-01 (slice 8a): The initial listing sends counts and facets to the controls and renders the
  cards on the server. SVG descendants are opaque to hydration. The generator supplies the
  geometry and palette, and catalogue titles are escaped before insertion. This targets
  Lighthouse performance and LCP by reducing startup JavaScript and hydration work.
- 2026-12-01 (slice 8a): Load the search client after the first paint and idle, or on interaction.
  Load the client grid and FLIP on the first successful result, the mobile sheet on open, and
  the product cart store on submit. The production chunk manifests show those modules and the
  art generator outside the initial home, listing, and product chunks. The splits target
  Lighthouse performance and LCP.
- 2026-12-01 (slice 8a): Keep URL and input updates urgent. Commit results, facet counts, and
  pagination together in a React transition. Cards keep SKU keys and memoise by their fields.
  FLIP measures up to 24 cards and skips stationary and offscreen animations. Result updates
  use FLIP and named View Transitions continue to handle navigation. This targets INP.
- 2026-12-01 (slice 8a): Preload the active brand's display font from the brand layout. The
  self-hosted faces retain their metric-adjusted fallbacks. This targets LCP and Lighthouse
  performance while preserving font layout metrics.

### INP pass (2026-12-01, traced)
- Search starts after the next paint (`afterNextPaint`), so input feedback paints first; the grid follows.
- The first swap from server cards to client cards is committed outside `startTransition`: same-name art
  boundaries unmounting and remounting made React run a full-page view transition. Later grid updates stay in a
  transition typed `listing-results` (mapped to `none`); navigation keeps the shared art transition.
- `.listing-grid` has its own compositor layer for the busy dim; facet groups are memoised; FLIP caches the
  theme motion scale (no per-update `getComputedStyle`).
- Display fonts use `font-display: optional` (preloaded): no late swap repaint of the LCP heading.
- Open: listing LCP 2.465 s (target <2.0 s); the document carries 24 inline-SVG cards twice (HTML + RSC payload).
