import { renderToReadableStream } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import HomePage from '../../app/[locale]/page';

const data = vi.hoisted(() => ({
  home: vi.fn(),
  season: vi.fn(),
  event: vi.fn(),
  partner: {} as Record<string, string>,
}));
vi.mock('@/lib/api', () => ({
  getSite: async () => ({
    currentSeason: { year: 2027 },
    features: { eventOnlineRegistration: true },
  }),
  getHome: data.home,
  getEvent: data.event,
  getCurrentSeason: data.season,
}));
vi.mock('next-intl/server', () => ({
  setRequestLocale: () => {},
  getTranslations: async () => ({
    has: (key: string) => Object.hasOwn(data.partner, key),
    raw: (key: string) => data.partner[key],
  }),
}));
vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
  useLocale: () => 'zh-CN',
  useFormatter: () => ({}),
}));
vi.mock('@/lib/jinbao', () => ({ JINBAO_2026_ID: 'partner' }));
vi.mock('@/lib/stadium-sound', () => ({
  useSoundEnabled: () => false,
  useSoundSupported: () => false,
}));
vi.mock('@/i18n/navigation', () => ({ Link: 'a' }));
vi.mock('@/i18n/href', () => ({ localPath: (path: string) => path }));
vi.mock('@/lib/account-rules', () => ({}));
vi.mock('@/lib/legal', () => ({}));
vi.mock('@/components/brand/PageSkeleton', () => ({ PageSkeleton: () => <div>Loading</div> }));
// Render the real hero, carousel and doors. Isolate only the data-heavy lower sections.
vi.mock('@/components/home/StandHero', () => import('./StandHero'));
vi.mock('@/components/home/FocusCarousel', () => import('./FocusCarousel'));
vi.mock('@/components/home/ContentDoors', () => import('./ContentDoors'));
vi.mock('@/components/home/UpcomingEvents', () => ({
  UpcomingEvents: ({ events }: { events: { id: string }[] }) => (
    <p>{'Events-' + events.map((e) => e.id).join(',')}</p>
  ),
}));
vi.mock('@/components/home/SeasonReview', () => ({ SeasonReview: () => <p>Review</p> }));
vi.mock('@/components/home/LatestNews', () => ({ LatestNews: () => <p>News</p> }));
vi.mock('@/components/home/EducationGlimpse', () => ({ EducationGlimpse: () => <p>Education</p> }));
vi.mock('@/components/home/StoryTimeline', () => ({ StoryTimeline: () => <p>Story</p> }));
vi.mock('@/components/home/HallGlimpse', () => ({ HallGlimpse: () => <p>Hall</p> }));
vi.mock('@/components/home/Partners', () => ({
  Partners: ({ event }: { event?: { id: string } }) => <p data-partner={event?.id}>Partners</p>,
}));

function fixture() {
  return {
    banners: ['first', 'second'].map((id) => ({
      id,
      title: id,
      imagePc: { url: '/' + id + '.jpg', alt: id },
      imageMobile: { url: '/' + id + '-mobile.jpg' },
      link: { type: 'NONE' },
    })),
    featuredExperts: [],
    upcomingEvents: [{ id: 'upcoming' }],
    partners: [],
  };
}

const render = () =>
  renderToReadableStream(
    <html>
      <body>
        <main>
          <HomePage params={Promise.resolve({ locale: 'zh-CN' })} />
        </main>
      </body>
    </html>,
  );
async function markup() {
  const stream = await render();
  await stream.allReady;
  return new Response(stream).text();
}

describe('日场首页', () => {
  beforeEach(() => {
    data.partner = {};
    data.home.mockResolvedValue(fixture());
    data.season.mockResolvedValue(null);
    data.event.mockReset();
  });
  it('看台、轮播、五个门头和后续栏目保持原有顺序，首帧不请求隐藏轮播图', async () => {
    const html = await markup();
    const anchors = [
      '<h1',
      'XMarching',
      '/art/scenes/x-field.webp',
      '/first.jpg',
      ...['events', 'academy', 'community', 'experts', 'about'].map(
        (door) => '/art/doors/' + door + '.webp',
      ),
      'Events-upcoming',
      '>Review<',
      '>News<',
      '>Education<',
      '>Story<',
      '>Hall<',
      '>Partners<',
    ];
    let last = -1;
    for (const name of anchors) {
      const current = html.indexOf(name, last + 1);
      expect(current, name).toBeGreaterThan(last);
      last = current;
    }
    expect(html).toContain('fetchPriority="high"');
    expect(html).toContain('x-field-800.webp 800w');
    expect(html).toContain('href="/learn"');
    expect(html).not.toContain('href="/learning"');
    expect(html).not.toContain('/second.jpg');
    expect(html).toContain('aria-pressed="true"');
  });
  it('赛事轮播跟随票卡状态与详情地址，不用宣传语代替报名状态', async () => {
    const home = fixture();
    const event = {
      id: 'current',
      slug: 'winter',
      name: 'Winter Open',
      phase: 'UPCOMING',
      registrationStatus: 'NOT_OPEN',
    };
    const banner = {
      ...home.banners[0],
      title: 'stale title',
      subtitle: 'stale status',
      link: { type: 'EVENT', target: event.slug },
    };
    data.home.mockResolvedValue({ ...home, upcomingEvents: [event], banners: [banner] });
    const html = await markup();
    expect(html).toContain(event.name);
    expect(html).toContain('status.NOT_OPEN');
    expect(html).toContain('href="/events/winter"');
    expect(html).not.toContain('stale');
    expect(data.event).not.toHaveBeenCalled();
  });
  it('补查跨赛季的赛事，撤下已失效的轮播', async () => {
    const home = fixture();
    const banners = ['archived', 'removed'].map((target) => ({
      ...home.banners[0],
      id: target,
      link: { type: 'EVENT', target },
    }));
    data.home.mockResolvedValue({ ...home, banners });
    data.event
      .mockResolvedValueOnce({ name: 'Past show', slug: 'archived', phase: 'ENDED' })
      .mockResolvedValueOnce(null);
    const html = await markup();
    expect(html).toContain('status.ENDED');
    expect(html).toContain('href="/events/archived"');
    expect(html).not.toContain('/events/removed');
  });
  it('允许跨季指定合作赛事，链接被其他记录复用时回到当季默认赛事', async () => {
    data.partner = { 'partnerEvent.slug': 'past-season', 'partnerEvent.id': 'archived' };
    data.season.mockResolvedValue({ quarters: [{ events: [{ id: 'partner' }] }] });
    data.event
      .mockResolvedValueOnce({ id: 'archived', slug: 'past-season' })
      .mockResolvedValueOnce({ id: 'replacement', slug: 'past-season' });
    expect(await markup()).toContain('data-partner="archived"');
    expect(await markup()).toContain('data-partner="partner"');
  });
  it('季历响应慢时先送出完整看台，拿到数据后再补合作信息', async () => {
    let finish!: () => void;
    data.season.mockImplementation(
      () =>
        new Promise<null>((resolve) => {
          finish = () => resolve(null);
        }),
    );
    const stream = await render();
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let first = '';
    while (!first.includes('XMarching')) {
      const chunk = await reader.read();
      if (chunk.done) break;
      first += decoder.decode(chunk.value);
    }
    finish();
    await stream.allReady;
    reader.releaseLock();
    expect(first).toContain('XMarching');
  });
  it('季历失败时仍展示全部入口与其他模块', async () => {
    data.home.mockResolvedValue({ ...fixture(), upcomingEvents: [] });
    data.season.mockRejectedValue(new Error('offline'));
    const html = await markup();
    expect(html).toContain('eventsAll');
    expect(html).toContain('>Partners<');
  });
  it('只将最近的三场已结束赛事补入无新场次的首页', async () => {
    data.home.mockResolvedValue({ ...fixture(), upcomingEvents: [] });
    const events = [1, 5, 3, 2, 4].map((id) => ({
      id,
      phase: id === 5 ? 'ONGOING' : 'ENDED',
      endAt: '2026-12-0' + id,
    }));
    data.season.mockResolvedValue({ quarters: [{ events }] });
    expect(await markup()).toContain('Events-4,3,2');
  });
});
