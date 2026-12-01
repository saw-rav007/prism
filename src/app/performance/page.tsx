import { StoreFooter, StoreHeader } from '@/components/StoreHeader';
import { readProof } from '@/lib/proof';

export const metadata = { title: 'Performance' };

const domainLabels = {
  skus: 'Catalogue SKUs',
  filterComputeP95Ms: 'Filter compute p95',
  inpMsThrottled: 'INP under CPU throttling',
  indexKbGz: 'Compressed catalogue index',
  jsKbInitialGz: 'Compressed initial JavaScript',
  facetCountPropertyTests: 'Facet-count property tests',
  themes: 'Themes',
};

export default async function PerformancePage() {
  const proof = await readProof();
  const mobile = proof?.lighthouse.mobile;

  return (
    <div className="store">
      <StoreHeader />
      <main className="shell section-space reading-page">
        <p className="eyebrow">Prism · Concept build</p>
        <h1>Performance</h1>
        <section className="proof-panel" aria-labelledby="measurements">
          <h2 id="measurements">Measurements</h2>
          {proof && mobile ? (
            <>
              <p className="muted">
                Recorded <time dateTime={proof.generatedAt}>{proof.generatedAt.slice(0, 10)}</time>{' '}
                · Commit <code>{proof.commit}</code>
              </p>
              <h3>Lighthouse mobile</h3>
              <dl className="metric-grid">
                <div>
                  <dt>Performance</dt>
                  <dd>{mobile.performance}</dd>
                </div>
                <div>
                  <dt>Accessibility</dt>
                  <dd>{mobile.accessibility}</dd>
                </div>
                <div>
                  <dt>Largest Contentful Paint</dt>
                  <dd>{mobile.lcpMs} ms</dd>
                </div>
                <div>
                  <dt>Cumulative Layout Shift</dt>
                  <dd>{mobile.cls}</dd>
                </div>
                <div>
                  <dt>Total Blocking Time</dt>
                  <dd>{mobile.tbtMs} ms</dd>
                </div>
              </dl>
              {Object.keys(proof.domain).length > 0 && (
                <>
                  <h3>Catalogue and interaction</h3>
                  <dl className="metric-grid">
                    {Object.entries(proof.domain).map(([key, { value, unit, method }]) => (
                      <div key={key}>
                        <dt>{domainLabels[key as keyof typeof domainLabels] ?? key}</dt>
                        <dd>
                          {String(value)}
                          {unit && ` ${unit}`}
                          <small>{method}</small>
                        </dd>
                      </div>
                    ))}
                  </dl>
                </>
              )}
            </>
          ) : (
            <p>not measured yet</p>
          )}
        </section>
        <section className="architecture-notes" aria-labelledby="architecture-title">
          <h2 id="architecture-title">How pages load</h2>
          <div className="collection-grid">
            <article>
              <h3>Catalogue in Postgres</h3>
              <p>
                The first listing page arrives as HTML. Postgres applies the URL filters and sort
                before returning the visible products.
              </p>
            </article>
            <article>
              <h3>Generated product art</h3>
              <p>
                Each product uses inline SVG based on its SKU and attributes. A fixed aspect ratio
                reserves space in the layout.
              </p>
            </article>
            <article>
              <h3>Local cart</h3>
              <p>
                The product form and cart use a small client component to keep the selection in your
                browser.
              </p>
            </article>
          </div>
        </section>
      </main>
      <StoreFooter />
    </div>
  );
}
