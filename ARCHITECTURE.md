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
Listing page SSR first 24 results with URL params; client hydrates only the facets/search islands;
grid updates via a lightweight client renderer (no full RSC round-trip per keystroke). Product art
inline SVG with fixed aspect-ratio. View Transitions for listing→product.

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
