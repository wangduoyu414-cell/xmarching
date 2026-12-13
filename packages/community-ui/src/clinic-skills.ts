/** 匿名官网没有学堂技能库权限。两端共用已核对的术语，筛选、提交仍传原 code。 */
export const CLINIC_SKILLS: Record<string, string> = {
  DRILL_ALIGNMENT: '队形对齐',
  STEP_SIZE: '步幅',
  POSTURE: '身体姿态',
  HORN_CARRIAGE: '持号姿势',
  CRAB_STEP: '蟹行步',
  BATTERY: '行进打击乐',
  STICK_HEIGHT: '起槌高度',
  UNISON: '齐奏',
  OTHER: '其他技能',
};

export function clinicSkillLabel(code: string, names: Record<string, string> = CLINIC_SKILLS) {
  const title = Object.hasOwn(names, code) && names[code]?.trim();
  if (title && title !== code) return title;
  if (Object.hasOwn(CLINIC_SKILLS, code)) return CLINIC_SKILLS[code]!;
  return names.OTHER ?? CLINIC_SKILLS.OTHER!;
}
