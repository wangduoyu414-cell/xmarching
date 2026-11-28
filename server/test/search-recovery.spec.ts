import { Search, searchHighlight } from '../src/domain/search/search';
describe('Search initialization and safe highlighting', () => {
  it('retries configuration after index creation succeeded but settings failed', async () => {
    let exists = false,
      configured = false,
      attempts = 0;
    const settings = { searchableAttributes: ['title'] };
    const service = Object.create(Search.prototype) as {
      ensure: (id: string, lang: string) => Promise<void>;
      settings: (lang: string) => object;
    };
    Object.defineProperty(service, 'settings', { value: () => settings });
    Object.defineProperty(service, 'client', {
      value: {
        createIndex: () => ({
          waitTask: async () => {
            exists = true;
            return { status: 'succeeded' };
          },
        }),
        index: () => ({
          getSettings: async () => {
            if (!exists) throw { cause: { code: 'index_not_found' } };
            return configured ? settings : {};
          },
          updateSettings: () => ({
            waitTask: async () => {
              if (++attempts === 1) throw new Error('temporary unavailable');
              configured = true;
              return { status: 'succeeded' };
            },
          }),
        }),
      },
    });
    await expect(service.ensure('content_ja', 'ja')).rejects.toThrow('temporary');
    await expect(service.ensure('content_ja', 'ja')).resolves.toBeUndefined();
    expect(configured).toBe(true);
    expect(attempts).toBe(2);
    await service.ensure('content_ja', 'ja');
    expect(attempts).toBe(2);
  });
  it('returns UPSTREAM_UNAVAILABLE and raises an alert when search is unavailable', async () => {
    const alert = jest.fn(async () => undefined),
      service = Object.create(Search.prototype) as Search;
    Object.defineProperties(service, {
      client: {
        value: {
          index: () => ({
            search: async () => {
              throw new Error('offline');
            },
          }),
        },
      },
      redis: { value: { client: { set: async () => 'OK' } } },
      notifications: { value: { adminAlert: alert } },
      prefix: { value: 'test_content_' },
    });
    await expect(
      service.query({ q: '鼓', page: 1, pageSize: 20, type: 'ARTICLE' }, 'zh-CN'),
    ).rejects.toMatchObject({
      code: 'UPSTREAM_UNAVAILABLE',
      status: 503,
    });
    expect(alert).toHaveBeenCalledTimes(1);
  });
  it('escapes raw HTML and preserves only the request-specific highlight markers', () => {
    expect(
      searchHighlight('<img onerror="x">OPEN太鼓CLOSE & <mark>x</mark>', 'OPEN', 'CLOSE'),
    ).toBe('&lt;img onerror=&quot;x&quot;&gt;<mark>太鼓</mark> &amp; &lt;mark&gt;x&lt;/mark&gt;');
  });
});
