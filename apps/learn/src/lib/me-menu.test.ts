import { describe, expect, it } from 'vitest';
import {
  ARCHIVE_HINTS,
  ME_GROUPS,
  ME_LINKS,
  type MeLinkKey,
  MINOR_COMMON,
  MINOR_FIRST_SCREEN,
  minorMoreGroups,
} from './me-menu';

const ALL = Object.keys(ME_LINKS) as MeLinkKey[];

describe('“我的”页入口', () => {
  it('未成年人首屏只有这 5 项', () => {
    expect([...MINOR_FIRST_SCREEN]).toEqual([
      'learning',
      'checkin',
      'participation',
      'privacy',
      'guardian',
    ]);
    // “常用”列表就是首屏里的三个链接，顺序一致
    expect(MINOR_COMMON).toEqual(
      MINOR_FIRST_SCREEN.filter((k) => k !== 'learning' && k !== 'guardian'),
    );
  });

  it('档案类入口的说明（措辞改了要同步改这里）', () => {
    expect(ARCHIVE_HINTS).toEqual({
      checkin: '每天练习打卡攒的印章。',
      participation: '参加过的每场演出一张。',
      certs: '考过的认证和累计学时。',
      resume: '可以导出给学校、乐团看的个人经历。',
      annual: '每年自动生成的一页总结。',
      credits: '别人把你写进作品或成绩时，要你确认一下。',
    });
    for (const key of Object.keys(ARCHIVE_HINTS) as (keyof typeof ARCHIVE_HINTS)[])
      expect(ME_LINKS[key].hint).toBe(ARCHIVE_HINTS[key]);
  });

  it('每个入口在成年人的分组里出现且只出现一次', () => {
    const keys = ME_GROUPS.flatMap((g) => g.keys);
    expect([...keys].sort()).toEqual([...ALL].sort());
  });

  it('未成年人：首屏加“更多成长档案”能到达所有入口，只少“对接与市场”', () => {
    const more = minorMoreGroups().flatMap((g) => g.keys);
    const adultOnly = ME_GROUPS.filter((g) => g.adultOnly).flatMap((g) => g.keys);
    expect(adultOnly).toEqual(['opportunities', 'requests', 'org', 'market', 'studio']);
    expect([...MINOR_COMMON, ...more].sort()).toEqual(
      ALL.filter((k) => !adultOnly.includes(k)).sort(),
    );
    expect(more.some((k) => MINOR_COMMON.includes(k))).toBe(false);
    expect(minorMoreGroups().map((g) => g.title)).toEqual(['履历与档案', '伴学与共练', '学堂设置']);
  });

  it('链接地址不变', () => {
    expect(Object.fromEntries(ALL.map((k) => [k, ME_LINKS[k].href]))).toEqual({
      drive: '/me/drive',
      resume: '/me/resume',
      participation: '/me/participation-cards',
      credits: '/me/credits',
      claim: '/claim',
      certs: '/me/certs',
      alumni: '/me/alumni',
      annual: '/me/annual-review',
      companion: '/companion',
      handoffs: '/me/companion-handoffs',
      camps: '/camps',
      live: '/live',
      opportunities: '/opportunities?tab=applied',
      requests: '/requests',
      org: '/org',
      market: '/market',
      studio: '/studio',
      entitlements: '/me/entitlements',
      checkin: '/checkin',
      privacy: '/me/privacy',
      moderation: '/me/moderation',
    });
  });
});
