import { useId } from 'react';
import { productArt, type ArtInput } from '@/lib/art/art';

const titleEntities: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#x27;',
};

// Use one opaque SVG subtree so hydration doesn't walk its title, clip path and shapes.
// The generator supplies fixed/validated colours and numeric path data. The only catalogue
// text in the markup is the escaped title. useId keeps the clip and title IDs per instance.
export function ProductArt({
  title,
  className,
  ...input
}: ArtInput & { title: string; className?: string }) {
  const spec = productArt(input);
  const uid = `art-${spec.key}-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const clip = `${uid}-c`;
  const titleId = `${uid}-t`;
  const safeTitle = title.replace(/[&<>"']/g, (c) => titleEntities[c]!);
  const paths = spec.shapes.map(({ d, fill, stroke, strokeWidth, opacity }) =>
    `<path d="${d}" fill="${fill}"` +
    (stroke === undefined ? '' : ` stroke="${stroke}"`) +
    (strokeWidth === undefined ? '' : ` stroke-width="${strokeWidth}"`) +
    (opacity === undefined ? '' : ` opacity="${opacity}"`) +
    '></path>',
  ).join('');
  const markup =
    `<title id="${titleId}">${safeTitle}</title>` +
    `<rect width="100" height="100" fill="${spec.background}"></rect>` +
    `<clipPath id="${clip}"><path d="${spec.silhouette}"></path></clipPath>` +
    `<g clip-path="url(#${clip})">${paths}</g>` +
    `<path d="${spec.silhouette}" fill="none" stroke="${spec.outline}" stroke-width="1.2"></path>`;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={spec.viewBox}
      role="img"
      aria-labelledby={titleId}
      className={`block aspect-square h-auto w-full ${className ?? ''}`}
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
}
