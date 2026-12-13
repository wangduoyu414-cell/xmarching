import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import { ME_KEY, useMe, watchSession } from './session';

afterEach(() => {
  vi.unstubAllGlobals();
});

it('未启用的访客查询即使命中旧缓存也不会将身份带到公开页面', () => {
  const client = new QueryClient();
  client.setQueryData(ME_KEY, { id: 'previous' });
  function Identity() {
    return useMe().me?.id ?? null;
  }
  expect(
    renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <Identity />
      </QueryClientProvider>,
    ),
  ).toBe('');
});

it('其他标签换号或退出时清掉个人数据，中止旧请求并保留公共字典', async () => {
  const client = new QueryClient();
  const storage = new Map([
    ['xm_signed_in', '1'],
    ['xm_session_revision', 'old'],
  ]);
  vi.stubGlobal('localStorage', { getItem: (key: string) => storage.get(key) ?? null });
  const browser = new EventTarget();
  vi.stubGlobal('window', browser);
  const notify = (key: string) =>
    browser.dispatchEvent(Object.assign(new Event('storage'), { key }));
  const key = ['my-registrations', 'owner', 'event', 'one'];
  const stop = watchSession(client);
  try {
    client.setQueryData(ME_KEY, { id: 'owner' });
    client.setQueryData(['countries'], ['CN']);
    client.setQueryData(key, ['private']);
    let request: AbortSignal | undefined;
    const pending = client.prefetchQuery({
      queryKey: key,
      queryFn: ({ signal }) => {
        request = signal;
        return new Promise(() => {});
      },
    });
    notify('unrelated');
    expect(client.getQueryData(key)).toEqual(['private']);
    storage.set('xm_session_revision', 'new');
    notify('xm_session_revision');
    expect(request?.aborted).toBe(true);
    await pending;
    expect(client.getQueryData(key)).toBeUndefined();
    expect(client.getQueryData(ME_KEY)).toBeUndefined();
    client.setQueryData(ME_KEY, { id: 'another' });
    client.setQueryData(['my-orders', 'another'], ['sensitive']);
    storage.delete('xm_signed_in');
    notify('xm_signed_in');
    expect(client.getQueryData(ME_KEY)).toBeNull();
    expect(client.getQueryData(['my-orders', 'another'])).toBeUndefined();
    expect(client.getQueryData(['countries'])).toEqual(['CN']);
  } finally {
    stop();
    client.clear();
  }
});
