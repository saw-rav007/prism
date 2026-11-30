# Prism: SPEC

**Concept build** by Shipwright Labs. Pillars: **Design + Performance**. Port 3105.

## The problem it proves we solve
For online stores, speed is revenue: slow pages and slow filters cost conversion (Shopify's own
2026 store data ties slower LCP and INP to lower conversion). Brands and agencies also want one
codebase that can wear several brand identities. Prism shows a headless storefront with a runtime
**theme engine** (three fictional brands, one codebase) and **instant search and filtering over
10,000 products**, with measured Core Web Vitals.

## What it is
A storefront for three fictional brands sharing one catalogue engine (all labelled fictional):
- **Fern & Flint**: outdoor gear (earthy, editorial).
- **Nocturne**: audio equipment (dark, technical).
- **Paloma**: ceramics and home (warm, airy).
10,000 seeded synthetic SKUs across the three (titles, attributes, prices in integer cents,
stock, ratings count without fake reviews). Product imagery is **generated** (SVG/CSS art per
product from its attributes), so there's no stock photography.

## Screens
| Screen | Purpose |
|---|---|
| `/` | Brand switcher, hero, featured collections, proof panel |
| `/[brand]` | Brand home with its theme |
| `/[brand]/c/[category]` | Listing: facets (category, price range, colour, material, size, in-stock, rating), sort, instant search, infinite or paged grid |
| `/[brand]/p/[sku]` | Product page: generated gallery, variants, add to cart, View Transition from listing |
| `/cart` | Local cart; "checkout" ends at a clear "concept build: no real checkout" screen |
| `/performance` | How it's fast: architecture notes + measured numbers from `proof/proof.json` |

## Acceptance criteria
- A1 Lighthouse mobile (median of 5) on `/`, a listing and a product page: performance **≥ 95**,
  accessibility **100**; LCP < 2.0 s; CLS < 0.05.
- A2 Filter/search interaction latency over 10k SKUs: p95 **< 50 ms** compute in the worker and
  **INP < 100 ms** in a scripted Playwright run with 4× CPU throttle.
- A3 First listing render is server-rendered (SEO + LCP); the client index loads after LCP.
- A4 Theme switch changes the whole identity (type, colour, radius, density, motion) with no
  layout shift and no full re-render; each theme passes contrast checks.
- A5 Facet counts are always correct (property test against a naive filter over the dataset).
- A6 URL is the state: every filter/sort/search combination is a shareable URL; back/forward work.
- A7 Reduced motion respected; keyboard-complete faceting; screen-reader announcements for result
  counts.

## Proof (`domain`)
`skus`, `filterComputeP95Ms`, `inpMsThrottled`, `indexKbGz`, `jsKbInitialGz`, `facetCountPropertyTests`,
`themes`.

## Out of scope
Real payments/checkout, inventory sync, CMS, user accounts, real reviews.
