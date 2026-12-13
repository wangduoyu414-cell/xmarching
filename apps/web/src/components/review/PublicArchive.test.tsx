import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import messages from '../../../messages/zh-CN.json';
import { ShowCredits } from '@/components/archive/ShowCredits';
import { publicResumeLink } from '@/lib/archive';
import type { ResumeItem, ShowCredit, WorkCard } from '@/lib/types';
import { WinnersBoard } from './WinnersBoard';
import { WorkTile } from './WorkTile';

vi.mock('@/i18n/navigation', () => ({ Link: 'a' }));

const render = (node: ReactNode) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="zh-CN" messages={messages} timeZone="Asia/Shanghai">
      {node}
    </NextIntlClientProvider>,
  );

const team = { id: 't', slug: 'team', name: '队伍名', logo: null, countryCode: 'CN' };
const event = { id: 'e', slug: 'event', name: '赛事名', startAt: '2026-07-01T08:00:00Z' };
const show = {
  id: 's',
  title: '节目名',
  cover: { id: 'cover', url: '/cover.jpg', width: 600, height: 900, alt: '封面' },
};

describe('公开节目和赛事关联', () => {
  it('只使用明确的节目引用，保留播放和赛事入口', () => {
    const work: WorkCard = {
      id: 'w',
      title: '录播',
      team,
      event,
      cover: null,
      durationSec: 60,
      season: { id: 'season', name: '', year: 2026 },
      locale: 'zh-CN',
      isFallback: false,
      featured: false,
      publishedAt: event.startAt,
      viewCount: 1,
      likeCount: 0,
      favoriteCount: 0,
    };
    const html = render(<WorkTile work={{ ...work, show }} linkTo="show" />);
    expect(html).toContain('/works/w');
    expect(html).toContain('/shows/s');
    expect(html).toContain('/cover.jpg');
    expect(html).toContain('2026 赛季');
    expect(render(<WorkTile work={work} linkTo="show" />)).not.toContain('/shows/');
    expect(render(<WorkTile work={work} linkTo="event" />)).toContain('/events/event');
  });

  it('单组也保留组别和三位成绩，无奖名时绝不将名次当成奖项，姓名授权不链到档案', () => {
    const entries = [
      {
        place: 1,
        team: { ...team, publicProfile: false },
        show,
        totalScore: 90.123,
        award: null,
        awardLabel: '',
        captions: [],
      },
      {
        place: 4,
        team: { ...team, id: 'public', slug: 'public' },
        show: { ...show, id: 'public' },
        totalScore: 87,
        award: 'SPECIAL' as const,
        awardLabel: '特别编排奖',
        captions: [],
      },
    ];
    const html = render(
      <WinnersBoard
        winners={{
          year: 2026,
          events: [
            {
              event,
              corrections: [],
              divisions: [{ code: 'a', name: '公开组', entries }],
            },
          ],
        }}
      />,
    );
    expect(html).toContain('公开组');
    expect(html).toContain('第 1 名');
    expect(html).toContain('90.123');
    expect(html).not.toMatch(/金奖|\/teams\/team|\/shows\/s/);
    expect(html).toContain('特别编排奖');
    expect(html).toContain('/shows/public');
    expect(html).toContain('/teams/public');
    expect(html).toContain('/events/event/results');
  });

  it('只展示该节目已确认且公开的个人或机构署名', () => {
    const credit: ShowCredit = {
      id: 'confirmed',
      showId: show.id,
      role: 'ARRANGER',
      status: 'CONFIRMED',
      subjectId: 'p',
      subjectType: 'PERSON',
      subject: { id: 'p', type: 'PERSON', name: '公开署名', slug: 'artist' },
    };
    const hidden = { ...credit, subject: { ...credit.subject, slug: 'hidden', name: '不公开' } };
    const html = render(
      <ShowCredits
        show={{
          id: show.id,
          credits: [
            credit,
            { ...hidden, id: 'pending', status: 'INVITED' },
            { ...hidden, id: 'name', subjectType: 'NAME_ONLY', nameText: '未核实' },
            { ...hidden, id: 'other', showId: 'other' },
            { ...hidden, id: 'mismatch', subjectId: 'another' },
          ],
        }}
      />,
    );
    expect(html).toContain('/people/artist');
    expect(html).toContain('编曲');
    expect(html).not.toMatch(/不公开|未核实|\/people\/hidden/);
  });

  it('公开参演卡和成绩只回到已知的节目及成绩来源，不根据标题或赛事 ID 猜节目', () => {
    function item(kind: string, path: string): ResumeItem {
      return {
        kind,
        id: 'item',
        title: '',
        subjectId: event.id,
        year: 2026,
        slug: event.slug,
        source: { type: kind, id: 'item', label: '', path },
      };
    }
    expect(publicResumeLink(item('RESULT', '/events/event#results'))).toBe('/events/event/results');
    expect(publicResumeLink(item('RESULT', '/events/event/results'))).toBe('/events/event/results');
    expect(publicResumeLink(item('PARTICIPATION_CARD', '/shows/s'))).toBe('/shows/s');
    expect(publicResumeLink(item('RESULT', '/events/../results'))).toBeNull();
    expect(publicResumeLink(item('PARTICIPATION_CARD', '/me/registrations/one'))).toBeNull();
    expect(publicResumeLink(item('OTHER', '/shows/s'))).toBeNull();
  });
});
