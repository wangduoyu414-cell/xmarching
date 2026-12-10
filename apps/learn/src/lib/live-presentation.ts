/**
 * 直播“同步课件”的纯函数（A5）。服务端规则（server/src/domain/ecosystem/live.ts presentation()）：
 * - LESSON：resourceId 是本场直播绑定课程里的课时 id；
 * - TIMELINE：resourceId 是已发布时间轴 id（旧数据，学堂不再发送）；
 * - NONE：不校验资源。“演示队形”和“关闭课件”都用 NONE，只靠 positionSeconds、playing 区分，
 *   所以舞台显隐只能用这里的 isPresActive 判断（FR-58 请求服务端加 DEMO 后去掉这个约定）。
 */

export type PresentationKind = 'NONE' | 'TIMELINE' | 'LESSON';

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
  kind: 'NONE' | 'LESSON';
}

export const DEMO_PRESENTATION_OPTION: PresentationOption = {
  value: DEMO_PRESENTATION_VALUE,
  label: '演示队形（不绑定课件）',
  kind: 'NONE',
};

export const LIVE_TIMELINE_UNAVAILABLE =
  '老师同步的课件你暂时无法查看（未开通或已下架），当前显示演示队形';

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
    (presentation.kind !== 'NONE' || presentation.playing || presentation.positionSeconds > 0),
  );
}

/**
 * 学员端时间轴从哪来：LESSON 按课时拉时间轴，拉不到（403/404）就提示并显示演示队形；
 * TIMELINE（旧数据）不请求，直接提示；NONE 显示演示队形，不提示。
 */
export function studentTimelineSource(
  presentation: PresentationLike | null | undefined,
  fetchFailed = false,
): { fetchLessonId: string | null; notice: string | null } {
  if (!presentation || presentation.kind === 'NONE') return { fetchLessonId: null, notice: null };
  if (presentation.kind === 'TIMELINE')
    return { fetchLessonId: null, notice: LIVE_TIMELINE_UNAVAILABLE };
  if (!presentation.resourceId) return { fetchLessonId: null, notice: LIVE_TIMELINE_UNAVAILABLE };
  return {
    fetchLessonId: presentation.resourceId,
    notice: fetchFailed ? LIVE_TIMELINE_UNAVAILABLE : null,
  };
}
