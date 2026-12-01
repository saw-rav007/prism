// Client side of search (slice 6, tier A): talks to the worker, falls back to /api/search until
// the index is ready, and coalesces bursts so only the latest query's answer is ever applied.
//
// Coalescing: at most one query in flight per back end. A new query while the worker is busy
// replaces the queued one (older queued callers resolve null); a new server query aborts the
// previous fetch. Callers also compare their own sequence numbers, so a late answer never wins.

import type { Brand } from '@/lib/catalogue/brands';
import { listingSearchEntries } from './url';
import type { SearchQuery, SearchResult } from './types';
import type { WorkerOut } from './worker';

export type Answer = { result: SearchResult; source: 'worker' | 'server'; ms: number };
type Waiting = { query: SearchQuery; resolve: (a: Answer | null) => void; started: number };

export class SearchClient {
  private worker: Worker | undefined;
  private ready = false;
  private failed = false;
  private nextId = 1;
  private inflight: (Waiting & { id: number }) | undefined;
  private queued: Waiting | undefined;
  private abort: AbortController | undefined;
  readonly onReady = new Set<() => void>();

  constructor(private readonly brand: Brand) {}

  get usingWorker() {
    return this.ready;
  }

  /** Start loading the index (idempotent). Call after LCP or on first interaction. */
  warm() {
    if (this.worker || this.failed) return;
    if (typeof Worker === 'undefined' || typeof DecompressionStream === 'undefined') {
      this.failed = true; // old browser: server fallback only
      return;
    }
    this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'prism-search' });
    this.worker.onmessage = (event: MessageEvent<WorkerOut>) => this.onMessage(event.data);
    this.worker.onerror = () => this.fail();
    this.worker.postMessage({ type: 'init', brand: this.brand });
  }

  dispose() {
    this.worker?.terminate();
    this.abort?.abort();
    this.queued?.resolve(null);
    this.inflight?.resolve(null);
  }

  search(query: SearchQuery): Promise<Answer | null> {
    return new Promise((resolve) => {
      const waiting: Waiting = { query, resolve, started: performance.now() };
      if (!this.ready) {
        void this.viaServer(waiting);
        return;
      }
      if (this.inflight) {
        this.queued?.resolve(null);
        this.queued = waiting;
        return;
      }
      this.send(waiting);
    });
  }

  private send(waiting: Waiting) {
    const id = this.nextId++;
    this.inflight = { ...waiting, id };
    this.worker!.postMessage({ type: 'query', id, query: waiting.query });
  }

  private drain() {
    this.inflight = undefined;
    const next = this.queued;
    this.queued = undefined;
    if (next) this.send(next);
  }

  private onMessage(message: WorkerOut) {
    switch (message.type) {
      case 'ready':
        this.ready = true;
        for (const fn of this.onReady) fn();
        return;
      case 'error':
        this.fail();
        return;
      case 'result':
        if (this.inflight?.id === message.id) {
          const w = this.inflight;
          this.drain();
          w.resolve({ result: message.result, source: 'worker', ms: performance.now() - w.started });
        }
        return;
      case 'not-ready':
      case 'invalid':
        if (this.inflight?.id === message.id) {
          const w = this.inflight;
          this.drain();
          void this.viaServer(w);
        }
        return;
    }
  }

  private fail() {
    this.failed = true;
    this.ready = false;
    this.worker?.terminate();
    this.worker = undefined;
    const pending = [this.inflight, this.queued].filter((w): w is Waiting & { id: number } => Boolean(w));
    this.inflight = undefined;
    this.queued = undefined;
    for (const w of pending) void this.viaServer(w);
  }

  private async viaServer(waiting: Waiting) {
    this.abort?.abort();
    const abort = (this.abort = new AbortController());
    const params = new URLSearchParams([
      ['brand', this.brand],
      ['category', waiting.query.category],
      ...listingSearchEntries(waiting.query),
    ]);
    try {
      const response = await fetch(`/api/search?${params}`, { signal: abort.signal });
      if (!response.ok) throw new Error(String(response.status));
      const result = (await response.json()) as SearchResult;
      waiting.resolve({ result, source: 'server', ms: performance.now() - waiting.started });
    } catch {
      waiting.resolve(null); // aborted (superseded) or failed: caller keeps the current results
    }
  }
}
