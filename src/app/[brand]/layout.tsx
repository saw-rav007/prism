import { notFound } from 'next/navigation';
import { preload } from 'react-dom';
import type { ReactNode } from 'react';
import { StoreFooter, StoreHeader } from '@/components/StoreHeader';
import type { Brand } from '@/lib/catalogue/brands';
import { brandParam } from '@/lib/catalogue/query';

const displayFonts: Record<Brand, string> = {
  'fern-and-flint': '/fonts/instrument-serif-italic-latin.woff2',
  nocturne: '/fonts/geist-latin.woff2',
  paloma: '/fonts/readex-pro-latin.woff2',
};

export default async function BrandLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ brand: string }>;
}) {
  const brand = brandParam.safeParse((await params).brand);
  if (!brand.success) notFound();
  preload(displayFonts[brand.data], { as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' });

  return (
    <div className="store" data-brand={brand.data}>
      <StoreHeader brand={brand.data} />
      {children}
      <StoreFooter />
    </div>
  );
}
