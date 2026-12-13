import { Search, searchHighlight } from '../src/domain/search/search';
describe('Search initialization and safe highlighting', () => {
  it('search keeps the independent team and event without stale participation fields or highlights', async () => {
    const team = {
      id: 'team',
      slug: 'archive',
      name: { en: 'Band' },
      intro: { en: 'Independent profile' },
      createdAt: new Date(),
      logoFileId: null,
    };
    const event = {
      id: 'event',
      slug: 'concert',
      name: { en: 'Concert' },
      startAt: new Date(),
      summary: { en: 'Programme' },
      description: {},
      coverFileId: null,
    };
    const client = {
      team: { findMany: async () => [team] },
      event: { findMany: async () => [event] },
      featureFlag: { findUnique: async () => ({ enabled: true }) },
      locale: { findMany: async () => [{ code: 'en', isDefault: true }] },
      articleCategory: { findMany: async () => [] },
    };
    const hits = ['TEAM', 'EVENT'].map((type) => ({
      type,
      id: type + '_' + type.toLowerCase(),
      entityId: type.toLowerCase(),
      summary: 'Withdrawn pairing',
      _formatted: { summary: 'Withdrawn pairing' },
      scheduleItems: [{ teamId: team.id }],
      results: [{ eventId: event.id }],
    }));
    const search: Search = Object.assign(Object.create(Search.prototype), {
      db: { client },
      presentation: { image: async () => null },
      find: async () => ({ result: { hits } }),
    });
    const response = await search.query({ q: 'concert', page: 1, pageSize: 20 }, 'en');
    expect(response.items).toMatchObject([
      { slug: 'archive', summary: 'Independent profile' },
      { slug: 'concert', summary: 'Programme' },
    ]);
    expect(JSON.stringify(response.items)).not.toMatch(/Withdrawn pairing|scheduleItems|results/);
  });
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
    let open = false;
    const search = jest.fn(async () => {
      throw new Error('offline');
    });
    const alert = jest.fn(async () => undefined),
      service = Object.create(Search.prototype) as Search;
    Object.defineProperties(service, {
      client: {
        value: {
          index: () => ({
            search,
          }),
        },
      },
      redis: {
        value: {
          client: {
            get: async () => (open ? '1' : null),
            set: async (key: string) => {
              if (key === 'search:unavailable') open = true;
              return 'OK';
            },
          },
        },
      },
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
    await expect(
      service.query({ q: '鼓', page: 1, pageSize: 20, type: 'ARTICLE' }, 'zh-CN'),
    ).rejects.toMatchObject({
      code: 'UPSTREAM_UNAVAILABLE',
      status: 503,
      retryAfter: 30,
      details: {
        reason: 'SEARCH_UNAVAILABLE',
        fallbackPaths: ['/'],
      },
    });
    expect(search).toHaveBeenCalledTimes(1);
    expect(alert).toHaveBeenCalledTimes(1);
    // Expiration admits a recovery probe rather than leaving search disabled indefinitely.
    open = false;
    await expect(
      service.query({ q: '鼓', page: 1, pageSize: 20, type: 'ARTICLE' }, 'zh-CN'),
    ).rejects.toThrow();
    expect(search).toHaveBeenCalledTimes(2);
  });
  it('escapes raw HTML and preserves only the request-specific highlight markers', () => {
    expect(
      searchHighlight('<img onerror="x">OPEN太鼓CLOSE & <mark>x</mark>', 'OPEN', 'CLOSE'),
    ).toBe('&lt;img onerror=&quot;x&quot;&gt;<mark>太鼓</mark> &amp; &lt;mark&gt;x&lt;/mark&gt;');
  });
});
