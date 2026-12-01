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
| Filter compute p95 | Approximately 0.919 ms | Query-engine calls timed under Node over 500 seeded queries |
| Largest per-brand index | Approximately 44.85 KiB gzip | Shipped index size on disk |
| Initial listing JavaScript | Approximately 178.53 KiB gzip | On-disk scripts referenced by the listing HTML, compressed for measurement |
| Facet-count properties | 1,200 seeded cases | Compared against a naive filter across the brands |
| Mobile accessibility and layout shift | Lighthouse accessibility 100 and CLS 0 | Worst page medians across the audited routes |
| Automated tests | 54 Vitest tests and 12 Playwright tests passed | Local proof run |

The local production build used seeded PGlite. Lighthouse simulated mobile and took the
median of five runs per page. The proof predates the home walkthrough.

### Missed targets

- **Lighthouse mobile performance.** The home page scored 84, the listing 89 and the product
  page 89. All missed the ≥95 target.
- **Throttled INP.** The scripted listing run measured 248 ms with the worker ready under
  4× CPU throttle. It missed the <100 ms target.
- **Mobile LCP.** The product page measured approximately 2.30 s, missing the <2.0 s target.

### Calibration

[PROGRESS.md](PROGRESS.md) records heavy background load during the run. The sibling
Ledgerline showcase scored below its committed proof under the same load, and Prism’s static
performance page also scored poorly. The calibration notes identify React and Next.js startup
work as a major contributor to blocking time. Rerun `npm run proof` on a quiet machine before
publishing figures. Listing INP still needs work. Hosted performance on Netlify and Neon is untested.
