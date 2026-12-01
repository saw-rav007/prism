import { PAGE_SIZE } from '@/search/types';

const motion = () => window.matchMedia('(prefers-reduced-motion: reduce)');

type Position = { left: number; top: number; bottom: number };
const playing = new WeakMap<HTMLElement, Animation[]>();
const scales = new WeakMap<HTMLElement, number>();

function measure(root: HTMLElement) {
  const cards = root.querySelector('.listing-grid')?.children;
  const positions = new Map<string, { card: HTMLElement; rect: Position }>();
  for (let i = 0; cards && i < Math.min(cards.length, PAGE_SIZE); i++) {
    const card = cards[i];
    if (card instanceof HTMLElement && card.dataset.sku) {
      positions.set(card.dataset.sku, { card, rect: card.getBoundingClientRect() });
    }
  }
  return positions;
}

export function snapshot(root: HTMLElement) {
  return motion().matches ? null : measure(root);
}

export function play(root: HTMLElement, before: NonNullable<ReturnType<typeof snapshot>>) {
  // Snapshot the old visual positions first, then remove active transforms before measuring destinations.
  playing.get(root)?.forEach((animation) => animation.cancel());
  playing.delete(root);
  const preference = motion();
  if (preference.matches) return;

  // The theme's motion scale is fixed per listing root; reading it each time forced a style recalc.
  let scale = scales.get(root);
  if (scale === undefined) {
    scale = Number(getComputedStyle(root).getPropertyValue('--prism-motion-duration-scale')) || 1;
    scales.set(root, scale);
  }
  const viewport = window.innerHeight;
  const visible = ({ top, bottom }: Position) => top < viewport && bottom > 0;
  const animations: Animation[] = [];
  for (const [sku, { card, rect }] of measure(root)) {
    const previous = before.get(sku)?.rect;
    if (!visible(rect) && !(previous && visible(previous))) continue;
    const x = previous ? previous.left - rect.left : 0;
    const y = previous ? previous.top - rect.top : 6;
    if (previous && x === 0 && y === 0) continue;
    const start = { transform: `translate(${x}px, ${y}px)`, opacity: previous ? 1 : 0 };
    animations.push(card.animate([start, { transform: 'none', opacity: 1 }], {
      duration: 220 * scale,
      easing: 'cubic-bezier(0.2, 0, 0.2, 1)',
    }));
  }
  if (!animations.length) return;
  playing.set(root, animations);
  const onMotion = () => {
    if (preference.matches) animations.forEach((animation) => animation.cancel());
  };
  preference.addEventListener('change', onMotion);
  void Promise.allSettled(animations.map((animation) => animation.finished)).then(() => {
    preference.removeEventListener('change', onMotion);
    if (playing.get(root) === animations) playing.delete(root);
  });
}
