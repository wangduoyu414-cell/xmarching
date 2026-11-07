import type { FlagTone } from './FlagTag';

/** 文章分类的旗色：新闻红、公告蓝、培训绿、研学黄；后台新增的分类用字标蓝 */
const TONES: Record<string, FlagTone> = {
  NEWS: 'red',
  ANNOUNCEMENT: 'blue',
  TRAINING: 'green',
  STUDY_TOUR: 'yellow',
};

export function categoryTone(code: string): FlagTone {
  return TONES[code] ?? 'navy';
}
