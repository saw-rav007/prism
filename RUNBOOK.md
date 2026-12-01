# Prism runbook

Prism is a concept build by Shipwright Labs. Its catalogue is read-only synthetic data and
the cart is stored in the browser. There is no scheduled demo reset or reset token.

**Every hosted procedure and check below is untested on real Netlify and Neon.**

## Configuration

| Variable | Where | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Netlify Builds and Functions | Neon URL for a read-only catalogue role. The initial provisioning command uses the owner's URL in a trusted local shell. |
| `PGLITE_DIR` | Local development | PGlite data directory, defaulting to `.data/prism`. |
| `DEMO_MODE` | Local environment | Demo marker. Prism serves the synthetic catalogue without a reset job. |

Set the hosted URL as a secret in Netlify. The app falls back to local PGlite when the URL
is absent. Keep the build and Functions pointed at the same seeded database per deploy
context so the worker index agrees with the pages and SQL fallback.
[Netlify build environment variables](https://docs.netlify.com/build/configure-builds/environment-variables/) ·
[Netlify framework environment variables](https://docs.netlify.com/build/frameworks/use-environment-variables-with-frameworks/)

## Deploy to Netlify with Neon

1. **Create an empty Neon database for the demo.** Use a separate branch or database for
   previews. Get a direct connection URL for the database owner and set it as `DATABASE_URL`
   in a trusted local shell for initial provisioning. [Neon connection setup](https://neon.com/docs/connect/connect-from-any-app)
2. **Apply the schema and seed the catalogue.** Run `npm ci`, then run the PowerShell block
   below from the Prism directory. It uses the checked-in Drizzle migration and the same
   deterministic generator as the local seed, in one Neon HTTP transaction. Run it once
   against the empty database. `npm run seed` provisions local PGlite.

   ```powershell
   @'
   import { sql } from 'drizzle-orm';
   import { readMigrationFiles } from 'drizzle-orm/migrator';
   import { drizzle } from 'drizzle-orm/neon-http';
   import { neon } from '@neondatabase/serverless';
   import { attributes, categories, products, variants } from './src/lib/db/schema.ts';
   import { generateCatalogue } from './src/lib/db/seed.ts';

   if (!process.env.DATABASE_URL) throw new Error('Set the Neon owner DATABASE_URL');
   const db = drizzle(neon(process.env.DATABASE_URL));
   const catalogue = generateCatalogue();
   const migrations = readMigrationFiles({ migrationsFolder: './drizzle' });
   const queries = migrations.flatMap(({ sql: statements }) =>
     statements.filter((statement) => statement.trim()).map((statement) => db.execute(sql.raw(statement))),
   );
   queries.push(db.insert(categories).values(catalogue.categories));
   for (let offset = 0; offset < catalogue.products.length; offset += 500) {
     queries.push(db.insert(products).values(catalogue.products.slice(offset, offset + 500)));
   }
   for (let offset = 0; offset < catalogue.variants.length; offset += 500) {
     queries.push(db.insert(variants).values(catalogue.variants.slice(offset, offset + 500)));
     queries.push(db.insert(attributes).values(catalogue.attributes.slice(offset, offset + 500)));
   }
   await db.batch(queries);
   console.log(`Seeded ${catalogue.variants.length} synthetic SKUs into Neon.`);
   '@ | node --experimental-strip-types --input-type=module
   ```

3. **Grant read access.** Create a login role named `prism_reader` through SQL without admin
   role membership. Run these grants as the owner. Clear the owner URL from your local shell
   when provisioning is done. [Neon role management](https://neon.com/docs/manage/roles)

   ```sql
   GRANT USAGE ON SCHEMA public TO prism_reader;
   GRANT SELECT ON TABLE public.categories, public.products,
     public.variants, public.attributes TO prism_reader;
   ```

4. **Build and publish.** Import the repo in Netlify with Prism as the base directory.
   Set `DATABASE_URL` for the reader role in both Builds and Functions. The checked-in
   `netlify.toml` uses Node 22, `npm run build` and `.next`. The `prebuild` hook compiles
   themes and exports each brand's `.idx.gz` file into `public/index` using the Neon
   catalogue. Netlify detects the Next.js adapter. Next.js config provides response headers
   and the proxy generates the page CSP nonce. [Netlify Next.js setup](https://docs.netlify.com/build/frameworks/framework-setup-guides/nextjs/overview/)
5. **Smoke-test the deploy.** Open `/`, a storefront, a collection, a product and
   `/performance`. Confirm the proof appears. Filter and search in the collection and switch
   brands. Check that the index downloads and decodes, and verify `/api/search` responds when
   the worker is unavailable. Verify document security headers, distinct CSP nonces across
   fresh requests, the worker script CSP and the index response type in the browser.

## Rollback

In Netlify **Deploys**, open the last known good deploy and choose **Publish deploy**.
This restores its application bundle and generated indexes together. Verify the deployed
indexes still match the Neon catalogue and the deploy's credentials work. If those
credentials were rotated, rebuild the known good revision using the current URL. If the
catalogue or schema changed, use a compatible Neon recovery branch or provision a fresh
database from the matching revision, then rebuild against it. Repeat the smoke checks.
[Netlify deploy rollbacks](https://docs.netlify.com/deploy/manage-deploys/manage-deploys-overview/#rollbacks)

## Rotate credentials

`DATABASE_URL` is the only application secret. In Neon, create a replacement reader login
with the same grants, replace the secret in Netlify for Builds and Functions, then trigger
a fresh deploy. Verify the build and live pages and SQL fallback. Revoke the former
login after the new deploy works. If a credential was exposed, revoke it promptly and
check the logs and any preview contexts that used it. [Neon role management](https://neon.com/docs/manage/roles)

## Alerts and triage

Set up Netlify deploy failure notifications, an uptime check for `/` and a catalogue route,
and usage alerts for Netlify and Neon where available. Use function logs and the Neon
monitoring dashboard to investigate. [Netlify deploy management](https://docs.netlify.com/deploy/manage-deploys/manage-deploys-overview/#event-notifications) ·
[Neon monitoring](https://neon.com/docs/introduction/monitoring)

| Signal | What it can mean | First action |
| --- | --- | --- |
| Deploy fails during index export | Missing build credential, empty catalogue or invalid index | Check build logs and the Builds scope. Confirm the reader can query the seeded tables. |
| Uptime check fails or catalogue routes return server errors | Function error, unreachable Neon endpoint or invalid runtime credential | Check function logs and the Functions scope. Verify Neon connectivity and reader grants. |
| Search falls back to SQL or results differ after the worker loads | Missing, blocked or stale index | Check index and worker responses, the browser console and deployed headers. Rebuild against the same Neon database used at runtime. |
| Hosting or database usage alert | Build activity, function traffic or database compute is approaching a limit | Identify the source in the provider dashboards and check traffic to the SQL fallback. |
