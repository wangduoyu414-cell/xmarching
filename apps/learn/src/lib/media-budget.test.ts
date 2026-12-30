import { describe, expect, it } from 'vitest';
import { audioOptions, hlsBuffer, suspendPrefetch, videoCanStayActive } from './media-budget';

describe('播放与录制资源', () => {
  it('双片点评合计使用与单片课程相同的缓冲目标，保留回看区间', () => {
    const review = hlsBuffer('review');
    const lesson = hlsBuffer('lesson');
    expect(2 * review.maxBufferSize).toBe(lesson.maxBufferSize);
    expect(2 * review.maxMaxBufferLength).toBeLessThanOrEqual(lesson.maxMaxBufferLength);
    expect(review.backBufferLength).toBeGreaterThanOrEqual(8);
    expect(lesson.maxBufferLength).toBeGreaterThanOrEqual(lesson.backBufferLength);
  });

  it('弱网或省流模式从最低档开始，减半缓冲目标并保留回看区间', () => {
    for (const connection of [
      { saveData: true },
      { effectiveType: '3g' },
      { effectiveType: 'slow-2g' },
    ]) {
      const single = hlsBuffer('lesson', connection);
      const paired = hlsBuffer('review', connection);
      expect(single.startLevel).toBe(0);
      expect(single.maxBufferSize).toBe(2 * paired.maxBufferSize);
      expect(single.maxBufferSize * 2).toBe(hlsBuffer('lesson', {}).maxBufferSize);
      expect(paired.backBufferLength).toBeGreaterThanOrEqual(8);
    }
  });
  it('演奏保留高码率，短语音点评减半，保留浏览器已支持的音频类型', () => {
    for (const mime of ['audio/mp4', 'audio/webm;codecs=opus']) {
      expect(audioOptions(mime, 'music')).toEqual({ mimeType: mime, audioBitsPerSecond: 192000 });
      expect(audioOptions(mime, 'voice')).toEqual({ mimeType: mime, audioBitsPerSecond: 96000 });
    }
  });

  it('课程和对照视频须先取得画面，暂停后停止分片预取，拖动与播放时恢复', () => {
    expect(suspendPrefetch(true, false, 0)).toBe(false);
    expect(suspendPrefetch(true, false, 1)).toBe(false);
    expect(suspendPrefetch(true, false, 2)).toBe(true);
    expect(suspendPrefetch(true, true, 4)).toBe(false);
    expect(suspendPrefetch(false, false, 4)).toBe(false);
  });

  it('普通屏外和后台视频应暂停，画中画与可见全屏保留', () => {
    expect(videoCanStayActive(false, false, false, false)).toBe(false);
    expect(videoCanStayActive(true, true, false, true)).toBe(false);
    expect(videoCanStayActive(false, true, true, false)).toBe(true);
    expect(videoCanStayActive(false, false, false, true)).toBe(true);
    expect(videoCanStayActive(true, false, false, false)).toBe(true);
  });
});
