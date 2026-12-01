'use client';

import { useSyncExternalStore, type ReactNode } from 'react';
import { ViewTransition } from 'react';

// View transitions are skipped entirely under prefers-reduced-motion (A7), not just hidden by CSS:
// React would otherwise still drive Web Animations on the transition pseudo-elements.
const query = '(prefers-reduced-motion: reduce)';
let media: MediaQueryList | undefined;
const motion = () => (media ??= window.matchMedia(query));
const subscribe = (notify: () => void) => {
  motion().addEventListener('change', notify);
  return () => motion().removeEventListener('change', notify);
};
const reduced = () => motion().matches;
const navigationMotion = { default: 'auto', 'listing-results': 'none' };

export function ArtTransition({ name, children }: { name: string; children: ReactNode }) {
  const off = useSyncExternalStore(subscribe, reduced, () => false);
  return (
    <ViewTransition name={name} default={off ? 'none' : navigationMotion}>
      {children}
    </ViewTransition>
  );
}
