import { expect, it } from 'vitest';
import { loginHref, loginReturnPath } from './session';
import { teachingScope, teachingTarget } from './teach';

it('顶栏登录保留绑定所需的孩子和一次性码，忽略无关查询', () => {
  const path = loginReturnPath(
    '/children/bind',
    new URLSearchParams('child=C1&code=X_y-Z&token=none&from=elsewhere'),
  );
  const url = new URL(loginHref(path, 'zh-cn'), 'https://example.test');
  expect(url.searchParams.get('from')).toBe('/learn/children/bind?child=C1&code=X_y-Z');
});

const teamId = '01ARZ3NDEKTSV4RRFFQ69G5FAV';
const liveId = '01ARZ3NDEKTSV4RRFFQ69G5FAW';

it('个人中心登录后仅返回受支持的任务来源与订单编号', () => {
  const query = new URLSearchParams(`from=web-me&order=${teamId}&token=secret`);
  expect(loginReturnPath('/me/entitlements', query)).toBe(
    `/me/entitlements?from=web-me&order=${teamId}`,
  );
  expect(loginReturnPath(`/homework/${teamId}`, query)).toBe(`/homework/${teamId}?from=web-me`);
  expect(loginReturnPath('/me', query)).toBe('/me');
  expect(
    loginReturnPath('/messages', new URLSearchParams('tab=notices&from=learn-me&order=bad')),
  ).toBe('/messages?from=learn-me&tab=notices');
  for (const unsafe of [
    'from=//example.invalid&order=../private',
    `from=web-me&from=learn-me&order=${teamId}&order=${liveId}`,
    'from=unknown&order=not-an-id',
  ]) {
    expect(loginReturnPath('/me/entitlements', new URLSearchParams(unsafe))).toBe(
      '/me/entitlements',
    );
  }
});

it('作业通知的提交和点评编号仅成对回跳', () => {
  const path = '/homework/' + teamId;
  const pair = `submissionId=${teamId}&commentId=${liveId}`;
  expect(loginReturnPath(path, new URLSearchParams(pair))).toBe(path + '?' + pair);
  expect(loginReturnPath(path, new URLSearchParams(pair + '&commentId=bad'))).toBe(path);
});

it('工作台页内与页头共用受限的团、营、直播登录回跳', () => {
  const path = loginReturnPath(
    '/teach',
    new URLSearchParams(
      `team=${teamId}&tab=live&live=${liveId}&token=secret&from=https://elsewhere.test`,
    ),
  );
  expect(path).toBe(`/teach?team=${teamId}&tab=live&live=${liveId}`);
  expect(new URL(loginHref(path, 'zh-cn'), 'https://example.test').searchParams.get('from')).toBe(
    `/learn${path}`,
  );
  expect(
    loginReturnPath('/teach', new URLSearchParams(`camp=${teamId}&tab=reports&live=${liveId}`)),
  ).toBe(`/teach?camp=${teamId}&tab=reports`);
  expect(loginReturnPath('/teach', new URLSearchParams(`team=${teamId}&tab=unrecognized`))).toBe(
    `/teach?team=${teamId}`,
  );
});

it('重复、空、冲突或畸形目标登录后仍须重选，不能降为默认选第一个团', () => {
  for (const query of [
    `team=${teamId}&team=${teamId}`,
    `team=${teamId}&camp=${liveId}`,
    'team=',
    'team=https://elsewhere.test',
    'camp=bad-id',
  ]) {
    const path = loginReturnPath('/teach', new URLSearchParams(query));
    const returned = new URL(path, 'https://example.test').searchParams;
    const picked = teachingTarget({
      team: returned.get('team') ?? undefined,
      camp: returned.get('camp') ?? undefined,
    });
    expect(picked).toBe('INVALID');
    expect(
      teachingScope([{ type: 'TEAM', id: teamId, name: '有权团', role: 'TEAM_COACH' }], picked!),
    ).toBeUndefined();
  }
  expect(loginReturnPath('/teach', new URLSearchParams())).toBe('/teach');
});

it('合法但无权的目标也原样保留，由教学范围检查拒绝，不能换成其他有权团', () => {
  const path = loginReturnPath('/teach', new URLSearchParams(`team=${liveId}`));
  const picked = teachingTarget({
    team: new URL(path, 'https://example.test').searchParams.get('team')!,
  });
  expect(
    teachingScope([{ type: 'TEAM', id: teamId, name: '有权团', role: 'TEAM_COACH' }], picked!),
  ).toBeUndefined();
});

it('课程目录方向和课时来源可回跳，课程序言页面不接受任意参数', () => {
  expect(loginReturnPath('/courses', new URLSearchParams('track=MARCHING&token=secret'))).toBe(
    '/courses?track=MARCHING',
  );
  expect(loginReturnPath('/courses', new URLSearchParams('track=MARCHING&track=PERCUSSION'))).toBe(
    '/courses',
  );
  expect(
    loginReturnPath('/courses/glide-step', new URLSearchParams('from=elsewhere&token=secret')),
  ).toBe('/courses/glide-step');
  expect(
    loginReturnPath(
      `/lessons/${liveId}`,
      new URLSearchParams(`course=glide-step&homework=${teamId}&token=secret`),
    ),
  ).toBe(`/lessons/${liveId}?course=glide-step&homework=${teamId}`);
  expect(
    loginReturnPath(
      `/lessons/${liveId}`,
      new URLSearchParams('course=https://elsewhere.test&homework=bad'),
    ),
  ).toBe(`/lessons/${liveId}`);
});
it('顶栏保留投递与消息位置，普通页面不附带查询', () => {
  const query = new URLSearchParams('tab=applied&apply=O1&extra=x');
  expect(loginReturnPath('/opportunities', query)).toBe('/opportunities?apply=O1&tab=applied');
  expect(loginReturnPath('/messages', new URLSearchParams('tab=chat&chat=C1'))).toBe(
    '/messages?tab=chat&chat=C1',
  );
  expect(loginReturnPath('/me', query)).toBe('/me');
});

it('提问只保留来源分区，不转发多值和其他参数', () => {
  const ask = (search: string) => loginReturnPath('/community/ask', new URLSearchParams(search));
  expect(ask('space=brass&ticket=hidden')).toBe('/community/ask?space=brass');
  expect(ask('space=brass&space=drums')).toBe('/community/ask');
  expect(ask('space=..%2Fadmin')).toBe('/community/ask');
});
