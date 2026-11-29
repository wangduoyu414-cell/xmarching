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
