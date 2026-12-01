# Prism case study

**Concept build by Shipwright Labs.** Fern & Flint, Nocturne and Paloma are fictional brands.
All catalogue data is synthetic. Measurements come from the [committed proof](proof/proof.json).

## Problem

A storefront needs to render a useful collection page on arrival and stay responsive while
shoppers refine it. Brands also need typography, colour, spacing and motion that feel specific
to each storefront. Prism explores how to share the catalogue and storefront components while
meeting measurable performance targets.

## Build

- Next.js renders the first listing page from Postgres. Each build exports a compressed
  catalogue index per brand. The browser loads it after the first paint and when idle, or
  on interaction. SQL serves queries while the worker starts.
- The worker combines facet bitsets with text and range predicates. It computes each facet’s
  counts with the other filters applied. The URL holds the filter, search, sort and page state
  for shareable links and browser history.
- Brand tokens drive the storefront’s type, palette, shape, spacing and motion. Product art
  is generated from catalogue attributes. Client result rendering, the mobile filter sheet
  and cart behavior load when needed.

## Proof

| Metric | Result | Method |
| --- | --- | --- |
| Catalogue and themes | 10,000 synthetic SKUs across 3 themes | Decoded shipped indexes and source theme files |
| Filter compute p95 | 0.36 ms | Query-engine calls timed under Node over 500 seeded queries |
| Interaction to Next Paint | 40 ms at 4× CPU throttle | 20 scripted facet, search and sort interactions, Event Timing p98 |
| Lighthouse mobile performance | 96 home, 97 listing, 100 product | Simulated mobile, median of five per page |
| Mobile accessibility and layout shift | Accessibility 100, worst CLS 0.0006 | Worst page medians across the audited routes |
| Largest per-brand index | 44.85 KiB gzip | Shipped index size on disk |
| Initial listing JavaScript | 140.13 KiB gzip | Scripts referenced by the listing HTML, excluding noModule polyfills |
| Facet-count properties | 1,200 seeded cases | Compared against a naive filter across the brands |
| Automated tests | 54 Vitest tests and 14 Playwright tests passed | Local proof run |

The local production build used seeded PGlite. A Ledgerline control run just before the proof
matched Ledgerline's own committed score, so the machine was quiet.

### How INP went from 248 ms to 40 ms

An earlier proof measured 248 ms. A Chrome trace and CPU profile under 4× CPU throttle showed
the time was presentation delay, not event handling. The first client result swapped the
server-rendered cards for client cards carrying the same view-transition names, so React ran a
full-page view transition. The worker also answered within the same frame, so the grid render
and its layout reads held back the paint of the clicked checkbox. The fix commits the first
swap as a normal update, waits for the next paint before searching, gives the busy dim its own
compositor layer and memoises the facet groups.

### Missed target

- **Simulated mobile LCP:** 2.477 s on the listing and 2.038 s on home against <2.0 s (product
  1.719 s passes). The five listing runs were 2477, 2531, 2472, 2525 and 1951 ms: the simulated
  value is not stable between runs, and earlier runs on the same build gave 1.87 s. The observed
  (unsimulated) listing LCP in the same trace was 280 ms on this machine. Changing the display
  fonts, inlining the CSS and deferring the below-fold card art did not move the simulated median.
  Hosted performance on Netlify and Neon is untested.
