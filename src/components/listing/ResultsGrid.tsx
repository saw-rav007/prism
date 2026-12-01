import type { ReactNode } from 'react';

export function ResultsGrid({ hasItems, children }: { hasItems: boolean; children: ReactNode }) {
  return hasItems ? (
    <div className="listing-grid">{children}</div>
  ) : (
    <p className="empty-state">No matching products. Try another search or clear the filters.</p>
  );
}
