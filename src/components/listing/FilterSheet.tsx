import { useLayoutEffect, useRef, type ReactNode } from 'react';

export function FilterSheet({ children, status, onClose }: {
  children: ReactNode;
  status: string;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);

  return (
    <dialog ref={dialog} id="listing-filters" className="facet-sheet" aria-labelledby="sheet-title" onClose={onClose}>
      <div className="sheet-header">
        <h2 id="sheet-title">Filters</h2>
        <form method="dialog">
          <button className="button button-secondary">Show results</button>
        </form>
      </div>
      <p className="sheet-status" role="status" aria-live="polite">{status}</p>
      {children}
    </dialog>
  );
}
