/// <reference lib="webworker" />
// Web Worker host for the query engine (slice 5, tier A). Protocol:
//   in:  { type: 'init', brand }            -> out: { type: 'ready', brand, count, loadMs } | { type: 'error', message }
//   in:  { type: 'query', id, query }       -> out: { type: 'result', id, result, computeMs }
// Queries that arrive before the index is ready are answered with { type: 'not-ready', id };
// the client sends those to /api/search instead (nothing blocks).

import { brands, type Brand } from '@/lib/catalogue/brands';
import { createEngine, type Engine } from './engine';
import { decodeIndex } from './index-format';
import type { SearchQuery } from './types';

export type WorkerIn = { type: 'init'; brand: Brand } | { type: 'query'; id: number; query: SearchQuery };
export type WorkerOut =
  | { type: 'ready'; brand: Brand; count: number; loadMs: number }
  | { type: 'error'; message: string }
  | { type: 'not-ready'; id: number }
  | { type: 'result'; id: number; result: ReturnType<Engine['query']>; computeMs: number };

const scope = self as unknown as DedicatedWorkerGlobalScope;
let engine: Engine | undefined;
let loading: Promise<void> | undefined;

const post = (message: WorkerOut) => scope.postMessage(message);

async function load(brand: Brand) {
  const started = performance.now();
  // The URL is built only from the brand enum, never from caller text.
  const response = await fetch(`/index/${brand}.bin`, { credentials: 'same-origin' });
  if (!response.ok) throw new Error(`index ${response.status}`);
  const index = decodeIndex(await response.arrayBuffer());
  if (index.brand !== brand) throw new Error('index brand mismatch');
  engine = createEngine(index);
  post({ type: 'ready', brand, count: index.count, loadMs: performance.now() - started });
}

scope.onmessage = (event: MessageEvent<WorkerIn>) => {
  const message = event.data;
  if (message.type === 'init') {
    if (!(brands as readonly string[]).includes(message.brand)) {
      post({ type: 'error', message: 'unknown brand' });
      return;
    }
    loading ??= load(message.brand).catch((error: unknown) => {
      loading = undefined;
      post({ type: 'error', message: error instanceof Error ? error.message : 'index load failed' });
    });
    return;
  }
  if (message.type === 'query') {
    if (!engine) {
      post({ type: 'not-ready', id: message.id });
      return;
    }
    const started = performance.now();
    const result = engine.query(message.query);
    post({ type: 'result', id: message.id, result, computeMs: performance.now() - started });
  }
};
