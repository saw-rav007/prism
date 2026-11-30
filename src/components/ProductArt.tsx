import { useId } from 'react';
import { productArt, type ArtInput } from '@/lib/art/art';

// Server component. Renders the ArtSpec as SVG elements (no dangerouslySetInnerHTML).
// Ids get a per-instance suffix from useId, so the same SKU can appear twice on a page.
// The aspect-square box keeps layout stable (no CLS). Caller sets viewTransitionName (slice 6).
export function ProductArt({
  title,
  className,
  ...input
}: ArtInput & { title: string; className?: string }) {
  const spec = productArt(input);
  const uid = `art-${spec.key}-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const clip = `${uid}-c`;
  const titleId = `${uid}-t`;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={spec.viewBox}
      role="img"
      aria-labelledby={titleId}
      className={`block aspect-square h-auto w-full ${className ?? ''}`}
    >
      <title id={titleId}>{title}</title>
      <rect width="100" height="100" fill={spec.background} />
      <clipPath id={clip}>
        <path d={spec.silhouette} />
      </clipPath>
      <g clipPath={`url(#${clip})`}>
        {spec.shapes.map((s, i) => (
          <path key={i} d={s.d} fill={s.fill} stroke={s.stroke} strokeWidth={s.strokeWidth} opacity={s.opacity} />
        ))}
      </g>
      <path d={spec.silhouette} fill="none" stroke={spec.outline} strokeWidth={1.2} />
    </svg>
  );
}
