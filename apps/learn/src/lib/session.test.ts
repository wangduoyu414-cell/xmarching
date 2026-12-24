import { QueryClient } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';
import { loginHref, loginReturnPath, watchSession } from './session';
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

it('同账号保留播放，隐藏标签切号立即锁定，前台核实换号或明确退出才撤回私有状态', () => {
  const client = new QueryClient();
  const win = new EventTarget();
  const doc = Object.assign(new EventTarget(), { visibilityState: 'hidden' });
  const local = new Map([
    ['xm_signed_in', '1'],
    ['xm_session_revision', 'a'],
  ]);
  vi.stubGlobal('localStorage', { getItem: (key: string) => local.get(key) });
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', doc);
  const check = vi.spyOn(client, 'fetchQuery').mockResolvedValue(null);
  const reset = vi.fn();
  const hold = vi.fn();
  const me = ['me'];
  client.setQueryData(me, { id: 'a' });
  const stop = watchSession(client, reset, hold);
  try {
    client.setQueryData(['lesson-play'], 'token');
    client.setQueryData(me, { id: 'a' });
    expect(client.getQueryData(['lesson-play'])).toBe('token');
    local.set('xm_session_revision', 'b');
    win.dispatchEvent(Object.assign(new Event('storage'), { key: 'xm_session_revision' }));
    expect(hold).toHaveBeenLastCalledWith('checking');
    expect(reset).not.toHaveBeenCalled();
    expect(check).not.toHaveBeenCalled();
    doc.visibilityState = 'visible';
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(check).toHaveBeenCalledWith(expect.objectContaining({ queryKey: me }));
    client.setQueryData(me, { id: 'b' });
    expect(reset).toHaveBeenCalledOnce();
    expect(hold).toHaveBeenLastCalledWith(null);
    expect(client.getQueryData(['lesson-play'])).toBeUndefined();
    client.setQueryData(['resume', 'b'], 'private');
    client.setQueryData(me, { id: 'c' });
    expect(client.getQueryData(['resume', 'b'])).toBeUndefined();
    local.clear();
    win.dispatchEvent(Object.assign(new Event('storage'), { key: null }));
    expect(client.getQueryData(me)).toBeNull();
  } finally {
    stop();
    client.clear();
    vi.unstubAllGlobals();
  }
});

it('前台核验网络异常时锁定页面但保留编辑器与令牌，同账号恢复或明确退出', async () => {
  const client = new QueryClient();
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('document', new EventTarget());
  const owner = { id: 'teacher' };
  const me = ['me'];
  client.setQueryData(me, owner);
  client.setQueryData(['lesson-play'], 'keep');
  const hold = vi.fn();
  const reset = vi.fn();
  const stop = watchSession(client, reset, hold);
  const fail = () =>
    client.fetchQuery({
      queryKey: me,
      retry: false,
      queryFn: async () => {
        throw new Error('network');
      },
    });
  try {
    await expect(fail()).rejects.toThrow('network');
    expect(hold).toHaveBeenLastCalledWith('failed');
    expect(client.getQueryData(me)).toEqual(owner);
    expect(reset).not.toHaveBeenCalled();
    client.setQueryData(me, owner);
    expect(hold).toHaveBeenLastCalledWith(null);
    expect(reset).not.toHaveBeenCalled();
    expect(client.getQueryData(['lesson-play'])).toBe('keep');
    await expect(fail()).rejects.toThrow('network');
    client.setQueryData(me, null);
    expect(reset).toHaveBeenCalledOnce();
    expect(client.getQueryData(['lesson-play'])).toBeUndefined();
    expect(hold).toHaveBeenLastCalledWith(null);
  } finally {
    stop();
    client.clear();
    vi.unstubAllGlobals();
  }
});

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

it('点评回跳仅随作业保留，布置作业回跳仅随课时保留段落和拍号', () => {
  const path = '/lessons/' + liveId;
  const pair = 'homework=' + teamId + '&comment=' + liveId;
  expect(loginReturnPath(path, new URLSearchParams(pair + '&startMs=400'))).toBe(path + '?' + pair);
  expect(loginReturnPath(path, new URLSearchParams('comment=' + liveId))).toBe(path);
  const form = '/teach/homework/new';
  const source = 'course=steps&lesson=' + liveId;
  expect(loginReturnPath(form, new URLSearchParams(source + '&set=A&count=4'))).toBe(
    form + '?' + source + '&set=A&count=4',
  );
  expect(loginReturnPath(form, new URLSearchParams(source + '&set=A&count=0'))).toBe(
    form + '?' + source,
  );
  expect(loginReturnPath(form, new URLSearchParams('set=A&count=4'))).toBe(form);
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

it.each(['/teach/homework/new', '/teach/live/new'])(
  '%s 登录后只保留唯一团营目标，冲突时仍要重选',
  (path) => {
    for (const key of ['team', 'camp']) {
      expect(
        loginReturnPath(path, new URLSearchParams(`${key}=${teamId}&tab=live&token=secret`)),
      ).toBe(`${path}?${key}=${teamId}`);
      expect(loginReturnPath(path, new URLSearchParams(`${key}=${teamId}&${key}=${teamId}`))).toBe(
        path + '?team=',
      );
    }
    expect(loginReturnPath(path, new URLSearchParams(`team=${teamId}&camp=${liveId}`))).toBe(
      path + '?team=',
    );
    expect(loginReturnPath(path, new URLSearchParams())).toBe(path);
  },
);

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

it('入门目录登录后保留难度和方向，不转发重复和未知难度', () => {
  expect(loginReturnPath('/courses', new URLSearchParams('level=BEGINNER&track=MARCHING'))).toBe(
    '/courses?level=BEGINNER&track=MARCHING',
  );
  expect(loginReturnPath('/courses', new URLSearchParams('level=BEGINNER&level=unknown'))).toBe(
    '/courses',
  );
  expect(loginReturnPath('/courses', new URLSearchParams('level=unknown'))).toBe('/courses');
});
