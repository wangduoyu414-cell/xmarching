import type { ManagedMember, WorkScope } from './teach';

type Learner = Pick<
  ManagedMember,
  | 'userId'
  | 'teamId'
  | 'status'
  | 'role'
  | 'graduatedAt'
  | 'createdAt'
  | 'fromYear'
  | 'toYear'
  | 'sectionCode'
  | 'sectionName'
>;
type Revision = { count: number; revision: string };

export function teachingSections(rows: readonly Learner[], teamId: string, now = Date.now()) {
  const year = new Date(now + 8 * 3600000).getUTCFullYear();
  const sections = new Map<string, string>();
  for (const member of rows) {
    const code = member.sectionCode;
    if (
      member.teamId !== teamId ||
      !member.userId ||
      !code?.trim() ||
      member.status !== 'CONFIRMED' ||
      member.graduatedAt ||
      !['MEMBER', 'LEADER', 'SECTION_LEADER'].includes(member.role) ||
      !(Date.parse(member.createdAt) <= now) ||
      (member.fromYear != null && member.fromYear > year) ||
      (member.toYear != null && member.toYear < year)
    )
      continue;
    sections.set(code, member.sectionName?.trim() || code);
  }
  return sections;
}

export function assignmentAudience(scope: Pick<WorkScope, 'id' | 'type'>, section: string) {
  if (scope.type === 'TEAM' && section) {
    return { scopeType: 'SECTION' as const, scopeId: scope.id, sectionCode: section };
  }
  return { scopeType: scope.type, scopeId: scope.id };
}

export function audienceReady(preview?: Revision): preview is Revision {
  return Boolean(
    preview && Number.isSafeInteger(preview.count) && preview.count > 0 && preview.revision?.trim(),
  );
}

export function sameAudience(confirmed?: Revision, current?: Revision): boolean {
  return (
    audienceReady(confirmed) &&
    audienceReady(current) &&
    confirmed.revision === current.revision &&
    confirmed.count === current.count
  );
}

export class AudienceChanged extends Error {
  constructor() {
    super('学员名单已变化，请核对接收范围并重新确认。');
  }
}
