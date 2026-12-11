import { describe, expect, it } from 'vitest';
import {
  LIVE_AV_ENABLED,
  liveHostName,
  liveModeLabel,
  liveReviewers,
  liveRoleLabel,
  MIC_LABEL,
  micStatusText,
} from './live';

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
