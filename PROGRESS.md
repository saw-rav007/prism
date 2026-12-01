# Prism progress

- 2026-12-01 slices 1+2 (Codex X-med, lead-reviewed): scaffold, schema, deterministic 10k seed, theme compiler + 3 themes.
- slice 3 [A] product art (224a168, review fixes 1a90261). slice 4 (Codex) SSR pages + self-hosted OFL fonts (d36171e).
- slice 5 [A] index + worker engine + /api/search + A5 property/parity tests (79efa3e, review fixes d06c573).
- slice 6 [A] client listing: URL state, facets, instant search, coalescing, aria-live, FLIP, View Transitions (eed5ba8).
  Browser check (next start, Chromium): filters/search/back work, worker answers queries, no console/CSP errors,
  listing JS ~145 KB encoded. 50 unit tests pass.
- Next: Codex review of slice 6; then (Sonnet) slice 7 e2e + inp-run + proof, slice 8 perf/visual QA/docs.
- Known: display-font preload pending; style-src still has 'unsafe-inline' (check in slice 8).
- Blockers: none.
- 2026-12-01 slice 6 review fixes committed (505393d). Budget meter: mode=pause (Claude 5h 62% + Codex weekly counted ahead of pace).
  Next on resume (Sonnet): slice 7 via ONE long Codex batch (Playwright e2e: filters, URL back/forward, theme switch no CLS, axe, reduced motion; inp-run.mjs at 4x CPU throttle; scripts/proof.mjs with domain metrics skus/filterComputeP95Ms/inpMsThrottled/indexKbGz/jsKbInitialGz/facetCountPropertyTests/themes), then slice 8 perf + visual QA + README/RUNBOOK(Netlify)/CASE_STUDY/.env.example.
- Blockers: usage (claude)
