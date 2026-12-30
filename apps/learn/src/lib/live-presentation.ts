/**
 * 直播“同步课件”的纯函数（A5）。服务端规则（server/src/domain/ecosystem/live.ts presentation()）：
 * - LESSON：resourceId 是本场直播绑定课程里的课时 id；
 * - TIMELINE：resourceId 是已发布时间轴 id（旧数据，学堂不再发送）；
 * - DEMO：明确选择示范队形；保留对旧版 NONE 播放状态的读取。
 */
import { parseTimelineV1, type TimelineV1 } from '@xmarching/timeline';

export type PresentationKind = 'DEMO' | 'NONE' | 'TIMELINE' | 'LESSON';

export interface PresentationLike {
  kind: PresentationKind;
  resourceId?: string;
  positionSeconds: number;
  playing: boolean;
}

export const DEMO_PRESENTATION_VALUE = 'demo';

export interface PresentationOption {
  value: string;
  label: string;
  kind: 'DEMO' | 'LESSON';
}

export const DEMO_PRESENTATION_OPTION: PresentationOption = {
  value: DEMO_PRESENTATION_VALUE,
  label: '演示队形（不绑定课件）',
  kind: 'DEMO',
};

export const LIVE_TIMELINE_UNAVAILABLE = '同步课件暂时无法显示，请核对课时权限或请老师检查时间轴。';

/** serverAt 记录最后一次控制动作的时间。保留秒的小数，暂停和结束时固定位置。 */
export function presentationSeconds(
  position: number,
  playing: boolean,
  serverAt: number | undefined,
  nowMs: number,
  duration = 86400,
) {
  if (!Number.isFinite(position) || !Number.isFinite(duration) || duration <= 0) return 0;
  const delta =
    playing && serverAt !== undefined && Number.isFinite(serverAt)
      ? Math.max(0, nowMs - serverAt) / 1000
      : 0;
  return Math.min(duration, Math.max(0, position + delta));
}

/** 本场直播绑定课程的 slug：从课程列表按 id 找，找不到返回 null */
export function courseSlugForSession(
  courses: readonly { id: string; slug: string }[] | undefined,
  courseId: string | null | undefined,
): string | null {
  if (!courseId) return null;
  return courses?.find((course) => course.id === courseId)?.slug ?? null;
}

/** 老师端下拉：演示队形 + 本课程里带 3D 时间轴的课时 */
export function presentationOptions(
  lessons: readonly { id: string; title: string; timelineId?: string | null }[] | undefined,
): PresentationOption[] {
  return [
    DEMO_PRESENTATION_OPTION,
    ...(lessons ?? [])
      .filter((lesson) => Boolean(lesson.timelineId))
      .map((lesson) => ({ value: lesson.id, label: lesson.title, kind: 'LESSON' as const })),
  ];
}

/** 3D 舞台是否显示：除“关闭课件”（NONE、未播放、进度 0）以外都显示 */
export function isPresActive(presentation: PresentationLike | null | undefined): boolean {
  return Boolean(
    presentation &&
    ['NONE', 'DEMO', 'LESSON', 'TIMELINE'].includes(presentation.kind) &&
    Number.isFinite(presentation.positionSeconds) &&
    presentation.positionSeconds >= 0 &&
    typeof presentation.playing === 'boolean' &&
    (presentation.kind !== 'NONE' || presentation.playing || presentation.positionSeconds > 0),
  );
}

/**
 * 学员端时间轴从哪来：LESSON 按课时拉时间轴，拉不到（403/404）就提示并暂停显示；
 * TIMELINE（旧数据）不请求，直接提示；NONE 显示演示队形，不提示。
 */
export function studentTimelineSource(
  presentation: PresentationLike | null | undefined,
  fetchFailed = false,
): { fetchLessonId: string | null; notice: string | null } {
  if (!presentation || presentation.kind === 'NONE' || presentation.kind === 'DEMO')
    return { fetchLessonId: null, notice: null };
  if (presentation.kind === 'TIMELINE')
    return { fetchLessonId: null, notice: LIVE_TIMELINE_UNAVAILABLE };
  if (!presentation.resourceId) return { fetchLessonId: null, notice: LIVE_TIMELINE_UNAVAILABLE };
  return {
    fetchLessonId: presentation.resourceId,
    notice: fetchFailed ? LIVE_TIMELINE_UNAVAILABLE : null,
  };
}

/**
 * 老师明确选“演示队形”时，直播间舞台用的内置 32 拍示范（4 个 Set）。
 * Set 用 count 写绝对拍号；每段都要有 type。模块加载时就解析：格式不对会让整个直播间打不开，
 * 所以 live-presentation.test.ts 里有一条用例兜底。
 */
export const LIVE_DEMO_TIMELINE: TimelineV1 = parseTimelineV1({
  version: 'XM_TIMELINE_V1',
  bpm: 120,
  meter: '4/4',
  avatar: 'drummer-01',
  field: { width: 32, depth: 20, unit: 'yard' },
  sets: [
    { id: 'A', count: 0 },
    { id: 'B', count: 8 },
    { id: 'C', count: 16 },
    { id: 'D', count: 24 },
  ],
  segments: [
    {
      from: 0,
      to: 8,
      type: 'exercise',
      title: { 'zh-CN': 'Set A → B · 8-to-5 前进展开' },
      camera: [{ at: 0, preset: 'stands' }],
    },
    {
      from: 8,
      to: 16,
      type: 'exercise',
      title: { 'zh-CN': 'Set B → C · 声部交错斜切' },
      camera: [{ at: 8, preset: 'top' }],
    },
    {
      from: 16,
      to: 24,
      type: 'exercise',
      title: { 'zh-CN': 'Set C → D · 向中线聚拢收口' },
      camera: [{ at: 16, preset: 'stands' }],
    },
    {
      from: 24,
      to: 32,
      type: 'exercise',
      title: { 'zh-CN': 'Set D · 全编制高潮定拍' },
      camera: [{ at: 24, preset: 'side' }],
    },
  ],
  tracks: {
    performers: [
      {
        id: 'd1',
        section: 'PERCUSSION',
        positions: { A: [-4, 4], B: [-3, 1], C: [-2, -1], D: [-2, -3] },
        actions: [{ from: 0, to: 32, clip: 'march_in_place' }],
      },
      {
        id: 'd2',
        section: 'PERCUSSION',
        positions: { A: [4, 4], B: [3, 1], C: [2, -1], D: [2, -3] },
        actions: [{ from: 0, to: 32, clip: 'march_in_place' }],
      },
      {
        id: 'b1',
        section: 'BRASS',
        positions: { A: [-8, 2], B: [-6, -2], C: [-4, -4], D: [-4, -1] },
        actions: [{ from: 0, to: 32, clip: 'march_in_place' }],
      },
      {
        id: 'b2',
        section: 'BRASS',
        positions: { A: [8, 2], B: [6, -2], C: [4, -4], D: [4, -1] },
        actions: [{ from: 0, to: 32, clip: 'march_in_place' }],
      },
      {
        id: 'g1',
        section: 'GUARD',
        positions: { A: [-10, -4], B: [-8, 2], C: [-6, 4], D: [-7, 2] },
        actions: [{ from: 0, to: 32, clip: 'march_in_place' }],
      },
      {
        id: 'g2',
        section: 'GUARD',
        positions: { A: [10, -4], B: [8, 2], C: [6, 4], D: [7, 2] },
        actions: [{ from: 0, to: 32, clip: 'march_in_place' }],
      },
    ],
    narration: [
      { from: 0, to: 8, text: { 'zh-CN': '前八拍保持 8-to-5 均速滑步，第 4 拍准时过中点。' } },
      { from: 8, to: 16, text: { 'zh-CN': '打击乐稳住中轴，铜管向内弧线推进。' } },
      { from: 16, to: 24, text: { 'zh-CN': '旗舞在外翼打开对角面，全队视线对齐主指挥。' } },
      { from: 24, to: 32, text: { 'zh-CN': '第 25 拍准时定拍，保持呼吸与号口水平。' } },
    ],
  },
});
