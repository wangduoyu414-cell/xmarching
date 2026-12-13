import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import messages from '../../../messages/zh-CN.json';
import AboutPage from '../../app/[locale]/about/page';
import type { LeaderItem } from '@/lib/types';

const api = vi.hoisted(() => ({ about: vi.fn(), experts: vi.fn(), distribution: vi.fn() }));
vi.mock('@/lib/api', () => ({
  getSite: async () => ({ social: [] }),
  getAbout: api.about,
  getExperts: api.experts,
  getExpertDistribution: api.distribution,
}));
vi.mock('next-intl/server', () => ({
  setRequestLocale: () => {},
  getTranslations: async () => (key: string) => key,
}));
vi.mock('@/i18n/navigation', () => ({ Link: 'a' }));
vi.mock('./SocialAccounts', () => ({ SocialAccounts: () => null }));

const leader: LeaderItem = {
  id: 'member',
  name: '林青',
  position: 'PRESIDENT',
  positionLabel: '联盟主席',
  avatar: null,
  country: { code: 'CN', name: '中国' },
  region: '浙江',
  regionCode: 'CN-ZJ',
  bio: '<p>本人履历</p><script>alert(1)</script>',
  locale: 'zh-CN',
  isFallback: false,
};

async function renderMembers(names: string[], leaders = [leader]) {
  const experts = names.map((name, i) => ({
    id: 'expert-' + i,
    name,
    country: leader.country,
    photo: { url: '/portrait.jpg' },
  }));
  api.about.mockResolvedValue({ leaders, stats: [], bases: [], intro: null });
  api.experts.mockResolvedValue({ total: experts.length, items: experts.slice(0, 4) });
  api.distribution.mockResolvedValue({
    totalExperts: experts.length,
    points: [{ country: leader.country, experts }],
  });
  const page = await AboutPage({ params: Promise.resolve({ locale: 'zh-CN' }) });
  const html = renderToStaticMarkup(
    <NextIntlClientProvider messages={messages} locale="zh-CN" timeZone="UTC">
      {page}
    </NextIntlClientProvider>,
  );
  return html.split('id="regional-members"')[1]?.split('</section>')[0] ?? '';
}

test('保留省份地图和本人履历，名人堂展示区之外的唯一同名专家也可直达', async () => {
  const html = await renderMembers(['甲', '乙', '丙', '丁', ' 林青 ']);
  expect(html).toContain('联盟主席');
  expect(html).toContain('aria-pressed="false"');
  expect(html).toContain('<p>本人履历</p>');
  expect(html).not.toContain('alert(1)');
  expect(html).toContain('href="/experts/expert-4"');
});

test('名单完整时不额外查询分布图', async () => {
  api.distribution.mockClear();
  expect(await renderMembers(['林青'])).toContain('href="/experts/expert-0"');
  expect(api.distribution).not.toHaveBeenCalled();
});

test('同名、近似姓名、国家不符或没有专家时只显示本人履历', async () => {
  const cases = [
    await renderMembers(['林青', '乙', '丙', '丁', '林青']),
    await renderMembers(['林青'], [leader, { ...leader, id: 'another' }]),
    await renderMembers(['林青老师']),
    await renderMembers(['林青'], [{ ...leader, country: { code: 'JP', name: '日本' } }]),
    await renderMembers([]),
  ];
  for (const html of cases) {
    expect(html).toContain('<p>本人履历</p>');
    expect(html).not.toContain('href="/experts/');
  }
});

test('无法核对完整名录时不依据前四人推断身份', async () => {
  api.distribution.mockRejectedValueOnce(new Error('offline'));
  const html = await renderMembers(['林青', '乙', '丙', '丁', '戊']);
  expect(html).toContain('<p>本人履历</p>');
  expect(html).not.toContain('href="/experts/');
});
