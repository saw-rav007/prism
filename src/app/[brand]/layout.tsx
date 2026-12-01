import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { StoreFooter, StoreHeader } from '@/components/StoreHeader';
import { geist } from '@/fonts/geist';
import { instrumentSerif } from '@/fonts/instrumentSerif';
import { readexPro } from '@/fonts/readexPro';
import { brandParam } from '@/lib/catalogue/query';

const fontClasses = {
  'fern-and-flint': `${instrumentSerif.variable} ${geist.variable}`,
  nocturne: geist.variable,
  paloma: readexPro.variable,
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

  return (
    <div className={`store ${fontClasses[brand.data]}`} data-brand={brand.data}>
      <StoreHeader brand={brand.data} />
      {children}
      <StoreFooter />
    </div>
  );
}
