import type { ResumeItem } from './types';

/**
 * 社区档案里几个由后端给出的取值（接口里是字符串），列在这里好按文案键翻译；
 * 不在表里的值不显示，避免把原始代码露给访客。
 */
export const ORG_TYPES = [
  'FACTORY',
  'BRAND',
  'DEALER',
  'REPAIR_RENTAL',
  'STUDIO',
  'SERVICE',
  'PERFORMANCE_TROUPE',
  'AGENCY',
  'ASSOCIATION',
  'TRAINING',
  'BASE',
  'OTHER',
] as const;

export const CREDIT_ROLES = [
  'CHOREOGRAPHER',
  'DRILL_DESIGNER',
  'ARRANGER',
  'VISUAL_DESIGNER',
  'COSTUME',
  'FLAG_DESIGN',
  'FLAG_PRODUCTION',
  'PROPS',
  'EQUIPMENT',
  'SECTION_COACH',
  'PRODUCER',
  'MEDIA',
  'OTHER',
] as const;

export const MEMBER_ROLES = [
  'LEADER',
  'TEACHER',
  'COACH',
  'SECTION_LEADER',
  'MEMBER',
  'ALUMNI',
  'STAFF',
] as const;

export const MENTOR_ROLES = ['MENTOR', 'MENTEE'] as const;

export function oneOf<T extends string>(
  list: readonly T[],
  value: string | null | undefined,
): value is T {
  return typeof value === 'string' && (list as readonly string[]).includes(value);
}

/** 履历指纹、核验和赛后内容包可能保留 #results，官网落点为独立成绩页。 */
export function publicResultPath(path: string | undefined): string | null {
  const event = path?.match(/^\/events\/([\w-]+)(?:#results|\/results)$/)?.[1];
  return event ? `/events/${event}/results` : null;
}

/** 只解析当前公开履历的已知来源。 */
export function publicResumeLink(item: ResumeItem): string | null {
  const { kind, source, slug, subjectId } = item;
  if (source && (source.type !== kind || source.id !== item.id)) return null;
  if (kind === 'RESULT') return publicResultPath(source?.path);
  if (kind === 'PARTICIPATION_CARD') {
    const show = source?.path.match(/^\/shows\/([\w-]+)$/)?.[1];
    return show ? `/shows/${show}` : null;
  }
  if (kind === 'CREDIT') {
    return /^[\w-]+$/.test(subjectId) && slug === subjectId ? `/shows/${subjectId}` : null;
  }
  if (!/^[\w-]+$/.test(slug)) return null;
  if (kind === 'TEAM_MEMBER' || kind === 'ALUMNI') return `/teams/${slug}`;
  if (kind === 'MENTORSHIP') return `/people/${slug}`;
  return null;
}
