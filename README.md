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

The [committed proof](proof/proof.json) (commit `a7896b9`) used a local production build with
seeded PGlite on a quiet machine (a Ledgerline control run just before it matched Ledgerline's own
proof). Lighthouse simulated mobile, median of five runs per page.

| Target | Recorded result | Required | Met |
| --- | --- | --- | --- |
| Lighthouse mobile performance | 96 home, 97 listing, 100 product | ≥95 on each page | yes |
| Lighthouse accessibility | 100 on each page | 100 | yes |
| CLS | 0.0006 worst page | <0.05 | yes |
| Scripted INP at 4× CPU throttle | 40 ms | <100 ms | yes |
| Filter compute p95 (10,000 SKUs) | 0.36 ms | <50 ms | yes |
| Mobile LCP (simulated) | 2.038 s home, 1.719 s product, **2.477 s listing** | <2.0 s | **no (home and listing)** |

Simulated listing LCP misses the target, and the five listing runs are not stable: 2477, 2531,
2472, 2525 and 1951 ms in the proof run (earlier runs on the same build gave 1.87 s). The observed,
unsimulated listing LCP in the same Lighthouse trace was 280 ms on this machine. Trying other fonts,
deferring below-fold art and inlining CSS did not move the simulated median, so it is reported as
measured, not explained away. Also measured: 54 Vitest and 12 Playwright tests passing, 1,200
facet-count property cases, initial listing JavaScript 140.13 KiB gzip, largest per-brand index
44.85 KiB gzip. Deployment on real Netlify and Neon is untested. See the [case study](CASE_STUDY.md).

[MIT license](LICENSE).
