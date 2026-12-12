import { PHASE_PRODUCTION_BUILD } from 'next/constants';

/** Only public GETs during static generation may wait for the API's rate window. */
export async function buildFetch(url: URL, init: RequestInit): Promise<Response> {
  let response = await fetch(url, init);
  if (process.env.NEXT_PHASE !== PHASE_PRODUCTION_BUILD) return response;
  let budget = 135000;
  for (let tries = 0; response.status === 429 && tries < 5; tries++) {
    const header = response.headers.get('Retry-After');
    if (!header || !/^\d+$/.test(header)) break;
    const wait = Math.max(1000, Number(header) * 1000) + 250 + Math.floor(Math.random() * 1200);
    if (wait > budget) break;
    budget -= wait;
    // Next retains a second stream for deduplication. Waiting for cancellation of
    // just this branch can stall until that unused copy is read or discarded.
    void response.body?.cancel().catch(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, wait));
    // A new signal bypasses per-render memoization of the earlier 429.
    response = await fetch(url, { ...init, signal: AbortSignal.timeout(15000) });
  }
  return response;
}
