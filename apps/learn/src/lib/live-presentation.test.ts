import { describe, expect, it } from 'vitest';
import {
  courseSlugForSession,
  DEMO_PRESENTATION_OPTION,
  isPresActive,
  LIVE_DEMO_TIMELINE,
  LIVE_TIMELINE_UNAVAILABLE,
  presentationOptions,
  presentationSeconds,
  studentTimelineSource,
} from './live-presentation';

const pres = (
  kind: 'DEMO' | 'NONE' | 'TIMELINE' | 'LESSON',
  positionSeconds = 0,
  playing = false,
  resourceId?: string,
) => ({ kind, positionSeconds, playing, ...(resourceId ? { resourceId } : {}) });

describe('courseSlugForSession', () => {
  const courses = [
    { id: 'C1', slug: 'drill-lab' },
    { id: 'C2', slug: 'snare' },
  ];
  it('按课程 id 找到 slug', () => expect(courseSlugForSession(courses, 'C2')).toBe('snare'));
  it('直播没绑课程或课程不在列表里：null', () => {
    expect(courseSlugForSession(courses, undefined)).toBeNull();
    expect(courseSlugForSession(courses, 'C9')).toBeNull();
    expect(courseSlugForSession(undefined, 'C1')).toBeNull();
  });
});

describe('presentationOptions', () => {
  it('没有课程详情：只有演示队形', () => {
    expect(presentationOptions(undefined)).toEqual([DEMO_PRESENTATION_OPTION]);
  });
  it('课程里没有带时间轴的课时：只有演示队形', () => {
    expect(
      presentationOptions([
        { id: 'L1', title: '视频课', timelineId: null },
        { id: 'L2', title: '测验' },
      ]),
    ).toEqual([DEMO_PRESENTATION_OPTION]);
  });
  it('有 2 个 3D 课时：演示队形 + 这两个课时（LESSON）', () => {
    expect(
      presentationOptions([
        { id: 'L1', title: '视频课', timelineId: null },
        { id: 'L2', title: '单人八拍', timelineId: 'T2' },
        { id: 'L3', title: '四人队形', timelineId: 'T3' },
      ]),
    ).toEqual([
      DEMO_PRESENTATION_OPTION,
      { value: 'L2', label: '单人八拍', kind: 'LESSON' },
      { value: 'L3', label: '四人队形', kind: 'LESSON' },
    ]);
  });
});

describe('isPresActive', () => {
  it('DEMO 暂停于零仍显示，NONE 关闭，演示不取课时', () => {
    expect(DEMO_PRESENTATION_OPTION.kind).toBe('DEMO');
    expect(isPresActive(pres('DEMO'))).toBe(true);
    expect(studentTimelineSource(pres('DEMO'))).toEqual({ fetchLessonId: null, notice: null });
    expect(isPresActive(pres('NONE'))).toBe(false);
  });
  it('按课件控制时间保留分数秒，暂停、时钟回退与播放结束均不越界', () => {
    expect(presentationSeconds(1, true, 1000, 1125, 5)).toBe(1.125);
    expect(presentationSeconds(1.25, false, 1000, 8000, 5)).toBe(1.25);
    expect(presentationSeconds(1, true, 1000, 500, 5)).toBe(1);
    expect(presentationSeconds(1, true, 1000, 8000, 5)).toBe(5);
  });
  it('没有 presentation 或“关闭课件”（NONE、0 秒、未播放）：不显示舞台', () => {
    expect(isPresActive(null)).toBe(false);
    expect(isPresActive({} as ReturnType<typeof pres>)).toBe(false);
    expect(isPresActive(pres('DEMO', Number.NaN))).toBe(false);
    expect(presentationSeconds(Number.NaN, false, 1000, 1125, 5)).toBe(0);
    expect(isPresActive(undefined)).toBe(false);
    expect(isPresActive(pres('NONE', 0, false))).toBe(false);
  });
  it('演示队形播放中，或暂停在 ≥1 秒：显示舞台', () => {
    expect(isPresActive(pres('NONE', 0, true))).toBe(true);
    expect(isPresActive(pres('NONE', 1, false))).toBe(true);
  });
  it('同步课时或旧的时间轴：显示舞台', () => {
    expect(isPresActive(pres('LESSON', 0, false, 'L2'))).toBe(true);
    expect(isPresActive(pres('TIMELINE', 0, false, 'T2'))).toBe(true);
  });
});

describe('studentTimelineSource', () => {
  it('NONE：不请求、不提示', () => {
    expect(studentTimelineSource(pres('NONE', 3, true))).toEqual({
      fetchLessonId: null,
      notice: null,
    });
    expect(studentTimelineSource(null)).toEqual({ fetchLessonId: null, notice: null });
  });
  it('LESSON：按课时 id 请求；请求失败时提示', () => {
    expect(studentTimelineSource(pres('LESSON', 0, true, 'L2'))).toEqual({
      fetchLessonId: 'L2',
      notice: null,
    });
    expect(studentTimelineSource(pres('LESSON', 0, true, 'L2'), true)).toEqual({
      fetchLessonId: 'L2',
      notice: LIVE_TIMELINE_UNAVAILABLE,
    });
  });
  it('TIMELINE（旧数据）：不请求，直接提示', () => {
    expect(studentTimelineSource(pres('TIMELINE', 0, true, 'T2'))).toEqual({
      fetchLessonId: null,
      notice: LIVE_TIMELINE_UNAVAILABLE,
    });
  });
});

describe('LIVE_DEMO_TIMELINE：直播间内置演示队形', () => {
  // 模块加载时就解析；以前四段都没写 type，解析器一抛错整个直播间就 500
  it('能被解析：32 拍、4 个 Set、6 名队员、每 8 拍一段旁白', () => {
    expect(LIVE_DEMO_TIMELINE.totalBeats).toBe(32);
    expect(LIVE_DEMO_TIMELINE.sets.map((set) => set.id)).toEqual(['A', 'B', 'C', 'D']);
    expect(LIVE_DEMO_TIMELINE.performers).toHaveLength(6);
    expect(LIVE_DEMO_TIMELINE.narration).toHaveLength(4);
  });
});
