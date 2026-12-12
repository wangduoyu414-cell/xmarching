import { describe, expect, it } from 'vitest';
import { legacyDestination, notificationHref } from './links';

describe('通知的跨应用与历史路径', () => {
  it('只允许同源路径，学堂和已有语言前缀不重复拼接', () => {
    for (const bad of ['//host', '/\\host', '/\thost', 'https://host', null])
      expect(notificationHref(bad, 'en')).toBeNull();
    expect(notificationHref('/learn/me#guardian', 'en')).toBe('/learn/me#guardian');
    expect(notificationHref('/zh-cn/community', 'en')).toBe('/zh-cn/community');
    expect(notificationHref('/me/orders?x=1', 'en')).toBe('/en/me/orders?x=1');
    expect(notificationHref('/learning', 'en')).toBe('/en/learning');
  });
  it.each([
    ['alumni', '/me/alumni'],
    ['me/inquiries', '/events'],
    ['teams/team/checklists/abc', '/events?teamId=team'],
    ['community/clinics/c1', '/clinics/c1'],
    ['community/questions/q1', '/community/q/q1'],
    ['community/moderation/id', '/me/moderation#id'],
    ['market/licenses', '/market#licenses'],
    ['market/consents', '/children'],
    ['applications/id', '/opportunities?tab=applied'],
    ...['delivery', 'completed', 'cancel'].map((suffix) => ['deals/id/' + suffix, '/deals/id']),
  ])('将历史地址 %s 指向 %s', (from, to) => {
    expect(legacyDestination(from!.split('/'))).toBe(to);
  });
  it('对未知地址和非法片段保留 404', () => {
    expect(legacyDestination(['unknown'])).toBeNull();
    expect(legacyDestination(['community', 'questions', '../abc'])).toBeNull();
  });
});
