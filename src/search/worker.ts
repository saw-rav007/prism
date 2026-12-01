/// <reference lib="webworker" />
// Web Worker host for the query engine (slice 5, tier A). One worker serves one brand.
//   in:  { type: 'init', brand }       -> { type: 'ready', brand, count, loadMs } | { type: 'error', message }
//   in:  { type: 'query', id, query }  -> { type: 'result', id, result, computeMs }
//                                       | { type: 'not-ready', id }   (client uses /api/search)
//                                       | { type: 'invalid', id, message }
// The index ships gzip-compressed (`/index/<brand>.idx.gz`, served as opaque bytes) and is
// inflated here with DecompressionStream, so the transfer size never depends on server config.

import { brands, type Brand } from '@/lib/catalogue/brands';
import { createEngine, type Engine } from './engine';
import { decodeIndex } from './index-format';
import { parseSearchQuery } from './validate';

export type WorkerIn = { type: 'init'; brand: Brand } | { type: 'query'; id: number; query: unknown };
export type WorkerOut =
  | { type: 'ready'; brand: Brand; count: number; loadMs: number }
  | { type: 'error'; message: string }
  | { type: 'not-ready'; id: number }
  | { type: 'invalid'; id: number; message: string }
  | { type: 'result'; id: number; result: ReturnType<Engine['query']>; computeMs: number };

const scope = self as unknown as DedicatedWorkerGlobalScope;
let engine: Engine | undefined;
let brand: Brand | undefined;

const post = (message: WorkerOut) => scope.postMessage(message);

async function load(which: Brand) {
  const started = performance.now();
  // The URL is built only from the brand enum, never from caller text.
  const response = await fetch(`/index/${which}.idx.gz`, { credentials: 'same-origin' });
  if (!response.ok || !response.body) throw new Error(`index ${response.status}`);
  const inflated = response.body.pipeThrough(new DecompressionStream('gzip'));
  const index = decodeIndex(await new Response(inflated).arrayBuffer());
  if (index.brand !== which) throw new Error('index brand mismatch');
  engine = createEngine(index);
  post({ type: 'ready', brand: which, count: index.count, loadMs: performance.now() - started });
}

scope.onmessage = (event: MessageEvent<WorkerIn>) => {
  const message: unknown = event.data;
  if (typeof message !== 'object' || message === null) return;
  const m = message as { type?: unknown; brand?: unknown; id?: unknown; query?: unknown };

  if (m.type === 'init') {
    if (typeof m.brand !== 'string' || !(brands as readonly string[]).includes(m.brand)) {
      post({ type: 'error', message: 'unknown brand' });
      return;
    }
    if (brand !== undefined) {
      if (brand !== m.brand) post({ type: 'error', message: `worker already serves ${brand}` });
      return; // same brand: already loading or ready
    }
    brand = m.brand as Brand;
    load(brand).catch((error: unknown) => {
      brand = undefined; // allow a retry
      post({ type: 'error', message: error instanceof Error ? error.message : 'index load failed' });
    });
    return;
  }

  if (m.type === 'query') {
    const id = typeof m.id === 'number' && Number.isSafeInteger(m.id) ? m.id : -1;
    const query = parseSearchQuery(m.query);
    if (!query.ok) {
      post({ type: 'invalid', id, message: query.error });
      return;
    }
    if (!engine) {
      post({ type: 'not-ready', id });
      return;
    }
    const started = performance.now();
    const result = engine.query(query.value);
    post({ type: 'result', id, result, computeMs: performance.now() - started });
  }
};
