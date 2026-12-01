import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { GET } from './route';

const call = (qs: string) => GET(new NextRequest(`http://localhost/api/search?${qs}`));

describe('/api/search input bounds (rejected before any database work)', () => {
  it('rejects oversized, unknown, repeated-scalar and missing-scope requests', async () => {
    expect((await call(`brand=paloma&category=vases&q=${'x'.repeat(33_000)}`)).status).toBe(400);
    expect((await call(`brand=paloma&category=vases${'&colour=a'.repeat(120)}`)).status).toBe(400);
    expect((await call('brand=paloma&category=vases&evil=1')).status).toBe(400);
    expect((await call('brand=paloma&category=vases&sort=price&sort=rating')).status).toBe(400);
    expect((await call('brand=acme&category=vases')).status).toBe(400);
    expect((await call('brand=paloma')).status).toBe(400);
  });
});
