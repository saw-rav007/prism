'use client';

import { useSyncExternalStore, type ReactNode } from 'react';
import { ViewTransition } from 'react';

// View transitions are skipped entirely under prefers-reduced-motion (A7), not just hidden by CSS:
// React would otherwise still drive Web Animations on the transition pseudo-elements.
const query = '(prefers-reduced-motion: reduce)';
const subscribe = (notify: () => void) => {
  const media = window.matchMedia(query);
  media.addEventListener('change', notify);
  return () => media.removeEventListener('change', notify);
};
const reduced = () => window.matchMedia(query).matches;

export function ArtTransition({ name, children }: { name: string; children: ReactNode }) {
  const off = useSyncExternalStore(subscribe, reduced, () => false);
  return (
    <ViewTransition name={name} default={off ? 'none' : 'auto'}>
      {children}
    </ViewTransition>
  );
}
