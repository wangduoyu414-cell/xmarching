import { afterEach, expect, it, vi } from 'vitest';
import { PHASE_PRODUCTION_BUILD } from 'next/constants';
import { buildFetch } from './build-fetch';

const url = new URL('http://localhost/api/v1/home');
const limited = (after = '2') =>
  new Response(null, { status: 429, headers: { 'Retry-After': after } });
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});
it('respects Retry-After for static generation and retains the request headers', async () => {
  vi.useFakeTimers();
  vi.stubEnv('NEXT_PHASE', PHASE_PRODUCTION_BUILD);
  const get = vi.fn().mockResolvedValueOnce(limited()).mockResolvedValueOnce(new Response('ok'));
  vi.stubGlobal('fetch', get);
  const request = buildFetch(url, { headers: { 'Accept-Language': 'fr' } });
  await vi.advanceTimersByTimeAsync(1999);
  expect(get).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(2000);
  expect((await request).status).toBe(200);
  expect(get.mock.calls[1][1].headers['Accept-Language']).toBe('fr');
});
it('starts the retry timer even while Next holds an unread clone of a 429 body', async () => {
  vi.useFakeTimers();
  vi.stubEnv('NEXT_PHASE', PHASE_PRODUCTION_BUILD);
  const response = new Response('limited', { status: 429, headers: { 'Retry-After': '1' } });
  const retained = response.clone();
  const get = vi.fn().mockResolvedValueOnce(response).mockResolvedValueOnce(new Response('ok'));
  vi.stubGlobal('fetch', get);
  try {
    const request = buildFetch(url, {});
    await vi.advanceTimersByTimeAsync(2500);
    expect(get).toHaveBeenCalledTimes(2);
    expect((await request).status).toBe(200);
  } finally {
    await retained.text();
  }
});

it('keeps live requests immediate and rejects invalid or excessive retry intervals', async () => {
  const get = vi
    .fn()
    .mockResolvedValueOnce(limited())
    .mockResolvedValueOnce(limited('999'))
    .mockResolvedValueOnce(limited('invalid'));
  vi.stubGlobal('fetch', get);
  vi.stubEnv('NEXT_PHASE', 'phase-production-server');
  expect((await buildFetch(url, {})).status).toBe(429);
  vi.stubEnv('NEXT_PHASE', PHASE_PRODUCTION_BUILD);
  expect((await buildFetch(url, {})).status).toBe(429);
  expect((await buildFetch(url, {})).status).toBe(429);
  expect(get).toHaveBeenCalledTimes(3);
});
