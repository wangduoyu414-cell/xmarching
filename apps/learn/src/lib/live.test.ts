import { describe, expect, it } from 'vitest';
import {
  LIVE_AV_ENABLED,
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

describe('liveReviewers：告诉学员谁在审弹幕', () => {
  it('没有助教时只有主讲老师', () => {
    expect(liveReviewers({ assistantIds: [] })).toBe('主讲老师');
  });

  it('有助教时写人数，重复的 id 只算一次', () => {
    expect(liveReviewers({ assistantIds: ['a'] })).toBe('主讲老师和 1 位助教');
    expect(liveReviewers({ assistantIds: ['a', 'b', 'a'] })).toBe('主讲老师和 2 位助教');
  });
});
