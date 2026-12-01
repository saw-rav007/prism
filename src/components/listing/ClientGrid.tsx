import { memo } from 'react';
import { ProductCard } from '@/components/ProductCard';
import type { SearchItem } from '@/search/types';
import { ResultsGrid } from './ResultsGrid';

// Worker and SQL replies create new objects, so memoise each card by its flat fields.
const ClientCard = memo(function ClientCard(item: SearchItem) {
  return <ProductCard item={item} />;
});

export const ClientGrid = memo(function ClientGrid({ items }: { items: SearchItem[] }) {
  return (
    <ResultsGrid hasItems={items.length > 0}>
      {items.map((item) => <ClientCard key={item.sku} {...item} />)}
    </ResultsGrid>
  );
});
