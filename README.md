# Prism

**Concept build by Shipwright Labs.** Fern & Flint, Nocturne and Paloma are fictional
storefronts. The catalogue is synthetic and the cart stays in the browser. Checkout ends at
a demo screen.

## The problem in 60 seconds

Shoppers need to narrow a large catalogue without waiting on every filter change. Brands need
distinct storefronts without maintaining a separate search engine and component library for
each one. Prism shares a catalogue engine across brand themes, renders the first collection
page on the server, and moves interactive filtering and search to a browser worker once its
index is ready. Try it from the home page by picking a brand, opening a collection, filtering
and searching, then switching brands in the header.

## Architecture

```mermaid
flowchart LR
  DB[Postgres or local PGlite] --> SSR[Next.js server-rendered pages]
  DB --> Fallback[SQL search fallback]
  DB --> Build[Build-time index exporter]
  Build --> Index[Compressed per-brand index]
  Index --> Worker[Browser search worker]
  SSR --> Listing[Listing controls and results]
  Listing <-->|Filters, results and counts| Worker
  Listing <-->|While the index loads| Fallback
  Themes[Brand theme tokens] --> SSR
  Listing <-->|Search, filters, sort and page| URL[Shareable URL]
```

## Local setup

Use Node 22 and run these commands from the Prism directory. Leave `DATABASE_URL` unset or
blank for PGlite. See [.env.example](.env.example) for local settings.

```sh
npm ci
npm run seed
npm run index
npm run dev
```

Open [Prism locally](http://localhost:3105). The seed applies the checked-in schema and loads
the deterministic catalogue. Rerun `npm run index` after reseeding if the dev server is running.
For the hosted setup, see the [runbook](RUNBOOK.md).

## Scripts and tests

| Command | What it does |
| --- | --- |
| `npm run dev` | Compile theme CSS and start Next.js in development mode |
| `npm run seed` | Apply migrations and seed local PGlite |
| `npm run index` | Export and validate the per-brand search indexes |
| `npm run build` / `npm start` | Compile themes, export indexes and build Next.js, then serve the production build |
| `npm run db:generate` | Generate Drizzle migration files from the schema |
| `npm run typecheck` / `npm run lint` | Run TypeScript and ESLint checks |
| `npm test` | Run Vitest, including facet-count property tests and SQL/worker parity checks |
| `npm run e2e` | Run Chromium Playwright tests for listing interactions, history, themes, accessibility, motion and index timing |
| `npm run proof` | Rebuild and regenerate the local proof report |

Install the Playwright browser with `npx playwright install chromium` before running e2e.
The e2e and proof scripts use the shared heavy-job lock from the parent `demos` directory.

## Measured status

The [committed proof](proof/proof.json) used a local production build with seeded PGlite.
It covers 10,000 synthetic SKUs and records 54 Vitest tests and 12 Playwright tests passing.
The Node query-engine benchmark measured approximately 0.919 ms p95. The worst mobile
Lighthouse page median reported accessibility 100 and CLS 0.

| Missed target | Recorded result | Required |
| --- | --- | --- |
| Lighthouse mobile performance | 84 on home, 89 on the listing, 89 on the product page | ≥95 on each page |
| Scripted INP at 4× CPU throttle | 248 ms | <100 ms |
| Mobile LCP | Approximately 2.30 s on the product page | <2.0 s |

Background load affected this run. Repeat `npm run proof` on a quiet machine before
publishing measurements. The committed proof predates the home walkthrough, and deployment
on real Netlify and Neon is untested. See the [case study](CASE_STUDY.md) for measurement details.

[MIT license](LICENSE).
