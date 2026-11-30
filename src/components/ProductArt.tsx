import { productArt, type ArtInput } from '@/lib/art/art';

// Server component. Renders the ArtSpec as SVG elements (no dangerouslySetInnerHTML).
// The wrapper keeps a fixed aspect-ratio box so the art never causes layout shift.
// `viewTransitionName` is set by the caller (listing card / product page) for slice 6.
export function ProductArt({
  title,
  className,
  ...input
}: ArtInput & { title: string; className?: string }) {
  const spec = productArt(input);
  const clip = `${spec.id}-c`;
  const titleId = `${spec.id}-t`;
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
        {spec.shapes.map((s, i) =>
          s.kind === 'rect' ? (
            <rect key={i} x={s.x} y={s.y} width={s.w} height={s.h} rx={s.rx} fill={s.fill} />
          ) : (
            <path
              key={i}
              d={s.d}
              fill={s.fill}
              stroke={s.stroke}
              strokeWidth={s.strokeWidth}
              opacity={s.opacity}
            />
          ),
        )}
      </g>
      <path d={spec.silhouette} fill="none" stroke={spec.outline} strokeWidth={1.2} />
    </svg>
  );
}
