export type LessonCovers = { lessonCover?: string; courseCover?: string };

/** 课程目录可能比播放凭证晚返回。仅跳过本次播放中加载失败的图片。 */
export function lessonPoster(
  { lessonCover, courseCover }: LessonCovers,
  failed: readonly string[],
) {
  return [lessonCover, courseCover].find((url) => url?.trim() && !failed.includes(url));
}
