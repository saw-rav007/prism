# Prism: DESIGN

Learn from the reference list in `../PLAN.md` (Stripe density, Linear precision, Vercel grids);
never copy layouts, copy or assets. Prism's own idea: *one product engine, three personalities*.

## Theme engine
A theme is a JSON token file (`src/themes/<brand>.json`) compiled at build time to CSS custom
properties under `[data-brand="<brand>"]`. Tokens cover more than colour:
| Group | Tokens |
|---|---|
| Colour | bg, surface, ink, muted, accent, accent-ink, line, sale, focus |
| Type | display family, body family, display weight, tracking, scale ratio, case (upper/normal) |
| Shape | radius (0 / 6 / 20 px), border width, card elevation |
| Density | grid gap, card padding, listing columns (desktop) |
| Motion | duration scale (0.8 / 1 / 1.25), easing, hover style (lift / underline / glow) |
| Art | product-art generator palette + pattern family (topographic / waveform / glaze) |

Brands:
- **Fern & Flint**: off-white + moss + rust; serif display (editorial), square corners, generous
  spacing, topographic-line product art.
- **Nocturne**: near-black + electric cyan; tight grotesk display uppercase, 6 px radius, dense
  grid, waveform product art, glow hover.
- **Paloma**: warm sand + terracotta; rounded humanist sans, 20 px radius, airy grid, glaze-blob
  product art, soft lift hover.
All fonts self-hosted, OFL, at most 2 families per brand, subset latin; preload only the active
brand's display font.

## Generated product art
Deterministic SVG from SKU attributes (seeded by SKU id): shape family by category, palette by
brand + colour attribute, pattern by material. Rendered server-side as inline SVG (small, crisp,
no image requests), with `aspect-ratio` boxes so nothing shifts.

## Motion
Durations scaled per theme. Listing → product uses the View Transitions API (shared element: the
product art) with a cross-fade fallback. Facet changes animate result count and grid items with
FLIP limited to the first 24 cards; nothing animates under reduced motion.

## Layout
Listing: facets in a left rail on desktop, bottom sheet on mobile (focus-trapped, Esc closes);
sticky search bar; result count `aria-live="polite"`. Product: art left, buy box right (stacked on
mobile), variants as radio groups.
