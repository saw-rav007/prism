import Link from 'next/link';
import { listingEntries, sorts, type ListingParams } from '@/lib/catalogue/query';

type Facet = 'colour' | 'material' | 'size';
const facets = { colour: 'Colour', material: 'Material', size: 'Size' } satisfies Record<
  Facet,
  string
>;

export function ListingFilters({
  path,
  filters,
  options,
  categories,
}: {
  path: string;
  filters: ListingParams;
  options: Record<Facet, string[]>;
  categories: { href: string; label: string }[];
}) {
  const fields = (
    <>
      <nav className="category-links" aria-label="Collections">
        {categories.map(({ href, label }) => (
          <Link key={href} href={href} aria-current={href === path ? 'page' : undefined}>
            {label}
          </Link>
        ))}
      </nav>
      <form action={path} className="filter-form">
        <input type="hidden" name="q" value={filters.q} />
        <input type="hidden" name="sort" value={filters.sort} />
        <fieldset>
          <legend>Price range</legend>
          <div className="price-fields">
            <label>
              Min USD
              <input
                type="number"
                name="min"
                min="0"
                max="21474836.47"
                step="0.01"
                defaultValue={filters.min === undefined ? undefined : filters.min / 100}
              />
            </label>
            <label>
              Max USD
              <input
                type="number"
                name="max"
                min="0"
                max="21474836.47"
                step="0.01"
                defaultValue={filters.max === undefined ? undefined : filters.max / 100}
              />
            </label>
          </div>
        </fieldset>
        {(Object.keys(facets) as Facet[]).map((name) => (
          <fieldset key={name}>
            <legend>{facets[name]}</legend>
            {[...new Set([...options[name], ...filters[name]])].map((value) => (
              <label className="check" key={value}>
                <input
                  type="checkbox"
                  name={name}
                  value={value}
                  defaultChecked={filters[name].includes(value)}
                />{' '}
                {value}
              </label>
            ))}
          </fieldset>
        ))}
        <label className="check">
          <input type="checkbox" name="stock" value="1" defaultChecked={filters.stock} /> In stock
          only
        </label>
        <label className="stack">
          Minimum rating
          <select
            name="rating"
            defaultValue={filters.rating === undefined ? '' : String(filters.rating / 10)}
          >
            <option value="">Any rating</option>
            <option value="3">3 stars</option>
            <option value="4">4 stars</option>
            <option value="5">5 stars</option>
          </select>
        </label>
        <div className="actions">
          <button className="button" type="submit">
            Apply filters
          </button>
          <Link href={path}>Clear all</Link>
        </div>
      </form>
    </>
  );

  return (
    <>
      <aside className="facet-rail" aria-label="Listing filters">
        <h2>Filters</h2>
        {fields}
      </aside>
      <div className="facet-mobile">
        <button
          className="button button-secondary"
          type="button"
          {...{ commandfor: 'listing-filters', command: 'show-modal' }}
        >
          Filters
        </button>
        <dialog id="listing-filters" className="facet-sheet" aria-labelledby="sheet-title">
          <div className="sheet-header">
            <h2 id="sheet-title">Filters</h2>
            <form method="dialog">
              <button className="button button-secondary">Close</button>
            </form>
          </div>
          {fields}
        </dialog>
      </div>
    </>
  );
}

export function ListingSearch({ path, filters }: { path: string; filters: ListingParams }) {
  return (
    <form action={path} className="listing-search" role="search">
      {listingEntries(filters)
        .filter(([name]) => name !== 'q' && name !== 'sort')
        .map(([name, value]) => (
          <input key={`${name}:${value}`} type="hidden" name={name} value={value} />
        ))}
      <label className="stack">
        Search this collection
        <input
          type="search"
          name="q"
          defaultValue={filters.q}
          maxLength={120}
          placeholder="Name, material or SKU"
        />
      </label>
      <label className="stack">
        Sort by
        <select name="sort" defaultValue={filters.sort}>
          {Object.entries(sorts).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <button className="button" type="submit">
        Search
      </button>
    </form>
  );
}
