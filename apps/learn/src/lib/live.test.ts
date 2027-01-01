import { describe, expect, it } from 'vitest';
import { beijingInputToIso } from './teach';
import {
  addMinutesInput,
  assistantCandidates,
  canScheduleLive,
  inputMinutes,
  isoToBeijingInput,
  LIVE_AV_ENABLED,
  liveFilter,
  liveFilterQuery,
  liveFilters,
  liveCreateBody,
  liveFormDefaults,
  liveFormErrors,
  livePatchBody,
  liveHostName,
  scopeLiveSessions,
  nextLiveRefresh,
  nextHeartbeatDelay,
  liveModeLabel,
  liveReviewers,
  liveRoleLabel,
  MIC_LABEL,
  micStatusText,
  onlineText,
} from './live';

describe('直播课表的筛选与返回路径', () => {
  it('五种状态能从详情地址还原，全部不附加筛选参数', () => {
    for (const { key } of liveFilters) {
      const query = liveFilterQuery(key);
      expect(liveFilter(new URLSearchParams(query).get('filter'))).toBe(key);
    }
    expect(liveFilterQuery('ALL')).toBe('');
  });
  it('旧地址及未支持的状态都显示全部', () => {
    for (const value of [null, '', 'ENDED', '/teach', 'MISSED&x=1']) {
      expect(liveFilter(value)).toBe('ALL');
    }
  });
});

describe('B11：学堂没有音视频能力时，直播间如实说明', () => {
  it('当前没有接入音视频 SDK，开关是关的', () => {
    expect(LIVE_AV_ENABLED).toBe(false);
  });

  it('无论服务端票据是 MOCK 还是 TRTC，都写“同步课堂（无音视频）”', () => {
    expect(liveModeLabel('MOCK')).toBe('同步课堂（无音视频）');
    expect(liveModeLabel('TRTC')).toBe('同步课堂（无音视频）');
  });

  it('接入音视频后（开关打开）恢复原来的通道名称', () => {
    expect(liveModeLabel('MOCK', true)).toBe('演练互动通道');
    expect(liveModeLabel('OFF', true)).toBe('同步课堂（无音视频）');
    expect(liveModeLabel('TRTC', true)).toBe('实时音视频');
  });

  it('入场身份：主讲、助教照写；没有音视频时连麦嘉宾按听课学员显示', () => {
    expect(liveRoleLabel('HOST')).toBe('主讲');
    expect(liveRoleLabel('ASSISTANT')).toBe('助教');
    expect(liveRoleLabel('VIEWER')).toBe('听课学员');
    expect(liveRoleLabel('GUEST')).toBe('听课学员');
    expect(liveRoleLabel('GUEST', true)).toBe('连麦学员');
  });

  it('成员状态不再提连麦，只保留“已移出”', () => {
    for (const status of ['OFF', 'REQUESTED', 'INVITED', 'ON'] as const)
      expect(micStatusText(status)).toBeNull();
    expect(micStatusText('REMOVED')).toBe('已移出');
  });

  it('开关打开后成员状态照旧显示连麦情况', () => {
    for (const status of ['OFF', 'REQUESTED', 'INVITED', 'ON', 'REMOVED'] as const)
      expect(micStatusText(status, true)).toBe(MIC_LABEL[status]);
  });
});

describe('onlineText：已记在线时长写成分和秒（B12）', () => {
  it('不到一分钟只写秒，满一分钟写分和秒，满一小时写小时和分', () => {
    expect(onlineText(0)).toBe('0 秒');
    expect(onlineText(59)).toBe('59 秒');
    expect(onlineText(60)).toBe('1 分 0 秒');
    expect(onlineText(1234)).toBe('20 分 34 秒');
    expect(onlineText(3600 + 5 * 60 + 9)).toBe('1 小时 5 分');
  });

  it('负数和小数不出怪数', () => {
    expect(onlineText(-3)).toBe('0 秒');
    expect(onlineText(61.9)).toBe('1 分 1 秒');
  });
});

describe('liveReviewers：告诉学员谁在审弹幕（FR-60 给了名字）', () => {
  const host = { userId: 'h', name: '王老师' };
  const ta = (userId: string, name: string) => ({ userId, name });

  it('没有助教时只写主讲', () => {
    expect(liveReviewers({ host, assistants: [] })).toBe('主讲王老师');
  });

  it('一两位助教时列名字，同一个人只算一次', () => {
    expect(liveReviewers({ host, assistants: [ta('a', '李老师')] })).toBe('主讲王老师和助教李老师');
    expect(
      liveReviewers({
        host,
        assistants: [ta('a', '李老师'), ta('b', '张老师'), ta('a', '李老师')],
      }),
    ).toBe('主讲王老师和助教李老师、张老师');
    expect(liveReviewers({ host, assistants: [ta('h', '王老师')] })).toBe('主讲王老师');
  });

  it('助教多时只列前两位再说人数', () => {
    expect(
      liveReviewers({
        host,
        assistants: [ta('a', '李老师'), ta('b', '张老师'), ta('c', '陈老师')],
      }),
    ).toBe('主讲王老师和李老师、张老师等 3 位助教');
  });

  it('账号已停用的不点名', () => {
    expect(
      liveReviewers({
        host: { userId: 'h', name: '已停用用户' },
        assistants: [ta('a', '已停用用户'), ta('b', '张老师')],
      }),
    ).toBe('主讲老师和助教张老师');
  });
});

describe('liveHostName：列表和直播间顶部写主讲是谁', () => {
  it('有名字就写名字，账号已停用返回 null，不点名', () => {
    expect(liveHostName({ host: { userId: 'h', name: '王老师' } })).toBe('王老师');
    expect(liveHostName({ host: { userId: 'h', name: '已停用用户' } })).toBeNull();
  });
});

describe('B17：谁能在工作台排直播（与服务端 manager() 一致）', () => {
  const adult = { isMinor: false };
  const team = { type: 'TEAM' as const, id: 't1' };
  const role = (scopeType: 'TEAM' | 'CAMP', scopeId: string, r: string) =>
    ({ scopeType, scopeId, role: r }) as Parameters<typeof canScheduleLive>[0][number];

  it('乐团管理员、教练能排，声部长不能', () => {
    expect(canScheduleLive([role('TEAM', 't1', 'TEAM_COACH')], team, adult)).toBe(true);
    expect(canScheduleLive([role('TEAM', 't1', 'TEAM_ADMIN')], team, adult)).toBe(true);
    expect(canScheduleLive([role('TEAM', 't1', 'SECTION_LEADER')], team, adult)).toBe(false);
  });

  it('同一个团既是声部长又是教练，按教练算；别的团的角色不算', () => {
    expect(
      canScheduleLive(
        [role('TEAM', 't1', 'SECTION_LEADER'), role('TEAM', 't1', 'TEAM_COACH')],
        team,
        adult,
      ),
    ).toBe(true);
    expect(canScheduleLive([role('TEAM', 't2', 'TEAM_COACH')], team, adult)).toBe(false);
  });

  it('学习营只认营负责人；未成年或没登录一律不能排', () => {
    const camp = { type: 'CAMP' as const, id: 'c1' };
    expect(canScheduleLive([role('CAMP', 'c1', 'CAMP_HEAD')], camp, adult)).toBe(true);
    expect(canScheduleLive([role('TEAM', 'c1', 'TEAM_COACH')], camp, adult)).toBe(false);
    expect(canScheduleLive([role('TEAM', 't1', 'TEAM_COACH')], team, { isMinor: true })).toBe(
      false,
    );
    expect(canScheduleLive([role('TEAM', 't1', 'TEAM_COACH')], team, null)).toBe(false);
  });
});

describe('B17：北京时间输入框的换算与本机时区无关', () => {
  it('ISO 转北京时间输入值，再转回去不变', () => {
    expect(isoToBeijingInput('2026-12-11T11:00:00.000Z')).toBe('2026-12-11T19:00');
    expect(isoToBeijingInput('2026-12-11T17:30:00.000Z')).toBe('2026-12-12T01:30');
    expect(beijingInputToIso(isoToBeijingInput('2026-12-11T11:05:00.000Z'))).toBe(
      '2026-12-11T11:05:00.000Z',
    );
    expect(isoToBeijingInput('不是时间')).toBe('');
  });

  it('加分钟可以跨天；算时长', () => {
    expect(addMinutesInput('2026-12-11T23:30', 45)).toBe('2026-12-12T00:15');
    expect(inputMinutes('2026-12-11T19:00', '2026-12-11T20:30')).toBe(90);
    expect(inputMinutes('', '2026-12-11T20:30')).toBeNull();
  });

  it('默认明天 19:00 开始、1 小时；“明天”按北京时间算', () => {
    const at = (iso: string) => liveFormDefaults(Date.parse(iso));
    expect(at('2026-12-10T15:00:00Z')).toMatchObject({
      start: '2026-12-11T19:00',
      end: '2026-12-11T20:00',
      allowBulletComments: true,
      assistantIds: [],
      courseId: '',
    });
    // UTC 还是 12-10，北京已经是 12-11 凌晨
    expect(at('2026-12-10T17:00:00Z').start).toBe('2026-12-12T19:00');
  });
});

describe('B17：排直播表单的前端校验', () => {
  const now = Date.parse('2026-12-10T12:00:00Z'); // 北京时间 12-10 20:00
  const ok = { ...liveFormDefaults(now), title: '滑步合练' };

  it('填好标题就能提交', () => {
    expect(liveFormErrors(ok, now)).toEqual({});
  });

  it('标题不能空、不能超过 200 字', () => {
    expect(liveFormErrors({ ...ok, title: '   ' }, now).title).toContain('写个标题');
    expect(liveFormErrors({ ...ok, title: '练'.repeat(201) }, now).title).toContain('200');
  });

  it('结束要晚于开始、晚于现在，一场不超过 24 小时', () => {
    const time = (start: string, end: string) => liveFormErrors({ ...ok, start, end }, now).time;
    expect(time('2026-12-11T19:00', '2026-12-11T19:00')).toBe('结束时间要晚于开始时间。');
    expect(time('2026-12-11T19:00', '2026-12-12T19:01')).toContain('24 小时');
    expect(time('2026-12-10T19:00', '2026-12-10T20:00')).toContain('已经过了');
    expect(time('2026-12-10T19:30', '2026-12-10T20:30')).toBeUndefined();
    expect(time('', '2026-12-11T20:00')).toBe('开始和结束时间都要填。');
  });

  it('助教最多 10 位，重复的只算一次', () => {
    const ids = Array.from({ length: 11 }, (_, i) => `u${i}`);
    expect(liveFormErrors({ ...ok, assistantIds: ids }, now).assistants).toContain('10 位');
    expect(liveFormErrors({ ...ok, assistantIds: ['a', 'a'] }, now).assistants).toBeUndefined();
  });
});

describe('B17：提交给服务端的内容', () => {
  const form = {
    title: ' 滑步合练 ',
    start: '2026-12-11T19:00',
    end: '2026-12-11T20:00',
    courseId: '',
    assistantIds: ['a', 'u1', 'a', 'b'],
    allowBulletComments: false,
  };

  it('新排：自己主讲，助教去重、去掉自己；连麦只能邀请，回放不许下载；没选课程就不带', () => {
    const body = liveCreateBody(form, { type: 'TEAM', id: 't1' }, 'u1');
    expect(body).toEqual({
      title: '滑步合练',
      hostUserId: 'u1',
      assistantIds: ['a', 'b'],
      audienceScope: { scopeType: 'TEAM', scopeId: 't1' },
      startAt: '2026-12-11T11:00:00.000Z',
      endAt: '2026-12-11T12:00:00.000Z',
      allowBulletComments: false,
      inviteOnlyMic: true,
      replayDownload: false,
    });
    expect(
      liveCreateBody({ ...form, courseId: 'c1' }, { type: 'CAMP', id: 'm1' }, 'u1'),
    ).toMatchObject({ courseId: 'c1', audienceScope: { scopeType: 'CAMP', scopeId: 'm1' } });
  });

  it('修改：带 version，不碰连麦和回放下载；课程传空串表示解除绑定', () => {
    const body = livePatchBody(form, { version: 3, hostUserId: 'u1' });
    expect(body).toMatchObject({ version: 3, assistantIds: ['a', 'b'], courseId: '' });
    expect(body).not.toHaveProperty('inviteOnlyMic');
    expect(body).not.toHaveProperty('replayDownload');
    expect(body).not.toHaveProperty('audienceScope');
  });
});

it('按最近一次排期结束时间刷新，历史记录不触发轮询', () => {
  const endAt = '2026-12-02T12:00:00Z';
  const now = Date.parse(endAt) - 60000;
  expect(nextLiveRefresh([{ status: 'MISSED', endAt }], now)).toBe(false);
  expect(nextLiveRefresh([{ status: 'SCHEDULED', endAt }], now)).toBe(60500);
});
describe('B17：工作台直播标签按范围分组', () => {
  const s = (id: string, status: string, startAt: string, scopeId = 't1') => ({
    id,
    status: status as 'LIVE',
    startAt,
    audienceScope: { scopeType: 'TEAM' as const, scopeId },
  });

  it('只要本团的；正在直播、即将开始按开始时间正序，最近结束倒序且最多 5 场', () => {
    const items = [
      s('u2', 'SCHEDULED', '2026-12-13T11:00:00Z'),
      s('u1', 'SCHEDULED', '2026-12-12T11:00:00Z'),
      s('l1', 'LIVE', '2026-12-10T11:00:00Z'),
      s('x', 'SCHEDULED', '2026-12-11T11:00:00Z', 't2'),
      ...['01', '02', '03', '04', '05', '06'].map((d) =>
        s(`p${d}`, 'ENDED', `2026-12-${d}T11:00:00Z`),
      ),
      s('c1', 'CANCELLED', '2026-12-09T11:00:00Z'),
      s('m1', 'MISSED', '2026-12-02T11:00:00Z'),
    ];
    const g = scopeLiveSessions(items, { type: 'TEAM', id: 't1' });
    expect(g.missed.map((x) => x.id)).toEqual(['m1']);
    expect(g.live.map((x) => x.id)).toEqual(['l1']);
    expect(g.upcoming.map((x) => x.id)).toEqual(['u1', 'u2']);
    expect(g.past.map((x) => x.id)).toEqual(['c1', 'p06', 'p05', 'p04', 'p03']);
  });
});

describe('B17：助教候选', () => {
  const m = (userId: string | undefined, role: string, nickname = userId, status = 'CONFIRMED') =>
    ({ userId, role, nickname, status }) as Parameters<typeof assistantCandidates>[0][number];

  it('只要已确认的老师、教练、团长、工作人员，不含主讲，同一个人只出现一次', () => {
    const list = assistantCandidates(
      [
        m('u3', 'STAFF', '周老师'),
        m('u2', 'TEACHER', '李老师'),
        m('u3', 'COACH', '周老师'),
        m('u4', 'SECTION_LEADER'),
        m('u5', 'MEMBER'),
        m('u1', 'TEACHER', '王老师'),
        m('u6', 'STAFF', '孙老师', 'PENDING'),
        m(undefined, 'TEACHER', '没有账号'),
      ],
      'u1',
    );
    expect(list).toEqual([
      { userId: 'u2', name: '李老师', note: '老师' },
      { userId: 'u3', name: '周老师', note: '教练' },
    ]);
  });

  it('编辑时现任助教不在名单里也保留', () => {
    const list = assistantCandidates([m('u2', 'TEACHER', '李老师')], 'u1', [
      { userId: 'u2', name: '李老师' },
      { userId: 'u9', name: '赵老师' },
    ]);
    expect(list.map((c) => `${c.name}·${c.note}`)).toEqual(['李老师·老师', '赵老师·现任助教']);
  });
});

it('spreads the first heartbeat and reaches a short check-in threshold without an extra interval', () => {
  const entered = { presentSeconds: 0, checkedIn: false, micStatus: 'OFF' as const };
  expect(nextHeartbeatDelay(entered, 60, 23)).toBe(23000);
  expect(nextHeartbeatDelay({ ...entered, presentSeconds: 57 }, 60, 30)).toBe(3000);
  expect(nextHeartbeatDelay({ ...entered, checkedIn: true }, 10, 30)).toBe(30000);
  expect(nextHeartbeatDelay(entered, undefined, 30)).toBe(30000);
  expect(nextHeartbeatDelay(undefined, 60, 30)).toBe(30000);
});
