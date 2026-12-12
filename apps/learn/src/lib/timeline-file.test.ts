import { ApiError } from '@xmarching/api-types';
import { canPublishTimeline } from './timeline-file';
import { describe, expect, it } from 'vitest';
import { UploadError } from './homework';
import { timelineFileName, timelineFileText, timelineSaveError } from './timeline-file';

it('已有许可的文件可留给课程使用，禁止重新上传为作品', () => {
  expect(canPublishTimeline({ segments: [] })).toBe(true);
  expect(canPublishTimeline({ xmarchingLicense: {} })).toBe(false);
  expect(canPublishTimeline({ xmarchingLicense: null })).toBe(false);
});

describe('时间轴存为作品文件（B7-F）', () => {
  it('文件名用作品标题，去掉文件名里不能有的字符', () => {
    expect(timelineFileName('开场 16 拍队形')).toBe('开场 16 拍队形.timeline.json');
    expect(timelineFileName('  A/B 段: "收拢"  ')).toBe('A-B 段- -收拢-.timeline.json');
  });

  it('没填标题叫“时间轴”；标题太长截到 60 个字', () => {
    expect(timelineFileName('')).toBe('时间轴.timeline.json');
    expect(timelineFileName('  ')).toBe('时间轴.timeline.json');
    expect(timelineFileName('长'.repeat(70))).toBe(`${'长'.repeat(60)}.timeline.json`);
  });

  it('只改了空格、换行算同一内容；内容不同就不同', () => {
    const a = timelineFileText(JSON.parse('{"bpm":100,"sets":[{"id":"A","count":0}]}'));
    const b = timelineFileText(
      JSON.parse('{\n  "bpm": 100,\n  "sets": [ {"id": "A", "count": 0} ]\n}'),
    );
    const c = timelineFileText(JSON.parse('{"bpm":120,"sets":[{"id":"A","count":0}]}'));
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });

  it('失败原因分开说：网络、太大、服务器校验没通过', () => {
    expect(timelineSaveError(new UploadError('network'))).toBe('上传没成功，请检查网络后重试。');
    expect(timelineSaveError(new ApiError(400, 'FILE_TOO_LARGE', 'too large'))).toBe(
      '时间轴超过 2 MB，精简后再存。',
    );
    expect(timelineSaveError(new ApiError(400, 'FILE_TYPE_NOT_ALLOWED', 'bad'))).toMatch(
      /^服务器校验没通过/,
    );
    expect(timelineSaveError(new ApiError(0, 'NETWORK_ERROR', 'offline'))).toBe(
      '网络不太好，请稍后再试。',
    );
  });
});
