import { describe, expect, it } from 'vitest';
import { safeRedirect } from './account-rules';
import { activityListHref, activityListQuery } from './learning-navigation';
import { loginSection, publicLoginHref } from './public-return';

const from = (path: string, search = '', hash = '') =>
  new URL(
    publicLoginHref(path, new URLSearchParams(search), hash),
    'http://localhost',
  ).searchParams.get('from');

describe('公共页登录与活动列表返回', () => {
  it.each(['teams', 'shows', 'people', 'orgs', 'gear'])('%s 档案操作登录后只返回原档案', (kind) => {
    const page = `/${kind}/indoor-brass-instructor`;
    const destination = safeRedirect(from(page, 'ticket=private', '#private'));
    expect(destination).toBe(page);
    expect(loginSection(destination)).toBe('community');
    expect(from(page + '/edit')).toBeNull();
  });
  it('活动列表、详情报名和返回沿用同一分类页码，丢弃其他参数', () => {
    const query = activityListQuery('TRAINING', '2');
    expect(activityListHref(query)).toEqual({
      pathname: '/learning',
      query: { category: 'TRAINING', page: '2' },
      hash: '#activities',
    });
    const search = new URLSearchParams(query).toString() + '&ticket=private';
    expect(from('/learning', search)).toBe('/learning?category=TRAINING&page=2#activities');
    expect(from('/learning', '', '#courses')).toBe('/learning#courses');
    expect(from('/learning/spring-camp', search, '#enroll')).toBe(
      '/learning/spring-camp?category=TRAINING&page=2#enroll',
    );
    expect(activityListQuery(['a', 'b'], ['3', '4'])).toEqual({});
    expect(activityListQuery('ALL&ticket=x', '1')).toEqual({});
    expect(activityListQuery(undefined, '0002')).toEqual({});
    expect(from('/learning', 'category=A&category=B&page=2&page=3')).toBe('/learning');
    expect(from('/learning', 'channel=NEWS&category=ANNOUNCEMENT&page=2&ticket=private')).toBe(
      '/learning?channel=NEWS&category=ANNOUNCEMENT&page=2#activities',
    );
    expect(from('/learning', 'channel=NEWS&channel=LEARNING')).toBe('/learning');
    expect(from('/learning', 'channel=OTHER')).toBe('/learning');
    expect(from('/about/bases/north', 'ticket=x')).toBe('/about/bases/north');
  });
  it('赛季、赛事、社区和回顾只带回公开字段', () => {
    expect(from('/season', 'scope=global&year=2026&code=secret')).toBe(
      '/season?year=2026&scope=global',
    );
    expect(from('/events/drum-2026', 'token=x', '#event-entry')).toBe(
      '/events/drum-2026#event-entry',
    );
    expect(from('/community', 'tab=latest&type=SHOW&token=private')).toBe(
      '/community?tab=latest&type=SHOW',
    );
    expect(from('/review/rankings', 'type=LIKES&order=123')).toBe('/review/rankings?type=LIKES');
    expect(from('/season', 'scope=alien&year=abcd', '#ticket')).toBe('/season');
  });
  it('报名修改和会员重新登记保留单一有效业务目标', () => {
    const register = '/events/drum-2026/register';
    const edit = 'edit=R20261229000951';
    expect(from(register, edit + '&ticket=private')).toBe(register + '?' + edit);
    expect(from(register, edit + '&' + edit)).toBe(register);
    expect(from(register, 'edit=next%2Fpage')).toBe(register);
    expect(from('/events/drum-2026', edit)).toBe('/events/drum-2026');
    expect(from('/about/join', 'reapply=1&token=secret')).toBe('/about/join?reapply=1');
    expect(from('/about/join', 'reapply=1&reapply=0')).toBe('/about/join');
    expect(from('/about/join', 'reapply=yes')).toBe('/about/join');
  });
  it('不会套娃、带走账号凭据或进入支付页', () => {
    for (const path of [
      '/',
      '/shop/checkout',
      '/login',
      '/preview/article',
      '/learn/join/code',
      '//cdn',
      '/me',
      '/events/..',
    ]) {
      expect(publicLoginHref(path, new URLSearchParams('ticket=sensitive'), '#private')).toBe(
        '/login',
      );
    }
    expect(safeRedirect(['/learning', '/me'])).toBe('/me');
  });
  it('按实际登录目的地给出本地化说明', () => {
    expect(loginSection('/learn/teach?team=abc')).toBe('academy');
    expect(loginSection('/learning?category=TRAINING#activities')).toBe('academy');
    expect(loginSection('/events/drums/register')).toBe('events');
    expect(loginSection('/me')).toBeUndefined();
  });
});
