# Prism progress

- 2026-12-01 slices 1+2 (Codex X-med, lead-reviewed): scaffold, schema, deterministic 10k seed, theme compiler + 3 themes.
- slice 3 [A] product art (3f45d18, review fixes c9062d5). slice 4 (Codex) SSR pages + self-hosted OFL fonts (26fe400).
- slice 5 [A] index + worker engine + /api/search + A5 property/parity tests (39b2c05, review fixes 6b2cb80).
- slice 6 [A] client listing: URL state, facets, instant search, coalescing, aria-live, FLIP, View Transitions (eee8af0).
  Browser check (next start, Chromium): filters/search/back work, worker answers queries, no console/CSP errors,
  listing JS ~145 KB encoded. 50 unit tests pass.
- Next: Codex review of slice 6; then (Sonnet) slice 7 e2e + inp-run + proof, slice 8 perf/visual QA/docs.
- Known: display-font preload pending; style-src still has 'unsafe-inline' (check in slice 8).
- Blockers: none.
- 2026-12-01 slice 6 review fixes committed (434f1ed). Budget meter: mode=pause (Claude 5h 62% + Codex weekly counted ahead of pace).
  Next on resume (Sonnet): slice 7 via ONE long Codex batch (Playwright e2e: filters, URL back/forward, theme switch no CLS, axe, reduced motion; inp-run.mjs at 4x CPU throttle; scripts/proof.mjs with domain metrics skus/filterComputeP95Ms/inpMsThrottled/indexKbGz/jsKbInitialGz/facetCountPropertyTests/themes), then slice 8 perf + visual QA + README/RUNBOOK(Netlify)/CASE_STUDY/.env.example.
- Blockers: usage (claude)
- 2026-12-01 slice 7 done (4423e17 + proof commit): 12 e2e pass, A3 holds (LCP ~700ms, index fetch ~1400ms). First proof is HONEST and MISSES targets:
  Lighthouse mobile perf 81-88 (target >=95), LCP 1.7-2.1s (<2.0), TBT 385-669ms, INP throttled 344ms (<100), initial JS 183 KB gz. a11y 100, CLS 0, filter p95 1.2ms.
  Slice 8 must cut main-thread JS: likely the 24-card hydration inside ListingApp (deferred item 14), art generation in browser, TBT. Fix by keeping initial cards server-rendered.
- 2026-12-01 slice 8a (Codex) committed: server-rendered first cards, split chunks, font preload. Proof now: Lighthouse mobile 84/89/89, TBT 408-601 ms, LCP 1.7-2.3 s, INP(4x) 248 ms, initial JS 178 KB gz.
  CALIBRATION: with the same machine load, Ledgerline (its own proof said 98) scored 85 and even Prism's static /performance page scores 84 (TBT ~600): framework chunks (react-dom 72 KB gz, next client 46 KB gz) dominate; a
  laptop under background load is ~2x slower than during the sibling proofs. So the >=95 / INP<100 targets are NOT met in this proof and must not be claimed. Re-run `npm run proof` on a quiet machine before any number is published; INP 248 ms (own code under 4x throttle) still needs work.
- 2026-12-01 INP pass (Opus, lead): traced under 4x CPU throttle (scripts/diag/*). Causes: first server->client grid
  swap triggered a full-page startViewTransition (~150 ms); grid commit landed before the input's paint; busy-dim repaint
  of 24 SVGs; whole-rail re-render. Fixes f6308cf + a6888c2. Quiet-machine proof 10805b1 (Ledgerline control 99):
  INP(4x) 56 ms, Lighthouse 99/97/100, a11y 100, CLS 0.0006, LCP 1.996 / 2.465 (listing, MISSES <2.0) / 1.717 s.
  Tried and reverted: experimental.inlineCss (single runs better, medians worse). Next for listing LCP: shrink the
  listing document (art as cacheable /art/<sku>.svg images or fewer inline-SVG cards above the fold) - a design decision.
- 2026-12-01 option (b) tried (deferred below-fold art, Codex X-high): e2e 14/14, but quiet-machine proof (Ledgerline control 99) listing LCP 2.480 s (was 2.465): NO gain, INP 72 ms (was 56). Not merged: kept on local branch `prism-defer-art` (a92d38b).
  Finding: listing LCP is bimodal under Lighthouse simulation (single runs 1.87 s or 2.47 s with identical observed LCP ~250 ms and same FCP), so the median flips on a model quirk, not on document size. Next idea needs a decision, not more tuning.
