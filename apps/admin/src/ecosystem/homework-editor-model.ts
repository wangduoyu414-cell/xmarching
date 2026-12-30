import { STAGE_ROLES, stageLabel } from '@xmarching/timeline';
import type { AdminLocale } from '../i18n';
import type { Schemas } from '@xmarching/api-types';

type Assignment = Schemas['HomeworkInputDto'];
type Patch = Schemas['HomeworkPatchDto'];
type Target = Schemas['HomeworkPracticeTargetDto'];
export type Homework = Schemas['HomeworkDto'];
export type Audience = Schemas['HomeworkAudienceDto'];
export type Scope = Pick<Assignment, 'scopeType' | 'scopeId' | 'sectionCode'>;
export type Preview = { scope: Scope; audience: Audience };
export type Draft = Scope & {
  title: string;
  instructions: string;
  dueAt: string;
  kind: Assignment['kind'];
  requiresRecordingConsent: boolean;
  lessonId: string;
  practiceTarget?: Partial<Target>;
  status: Homework['status'];
};

function beijing(ms: number) {
  return new Date(ms + 8 * 3600000).toISOString().slice(0, 16);
}

export function draftFrom(row: Partial<Homework>, now: number): Draft {
  return {
    scopeType: row.scopeType ?? 'TEAM',
    scopeId: row.scopeId ?? '',
    sectionCode: row.sectionCode,
    kind: row.kind ?? 'VIDEO',
    title: row.title ?? '',
    instructions: row.instructions ?? '',
    dueAt: row.dueAt
      ? beijing(Date.parse(row.dueAt))
      : beijing(now + 7 * 86400000).slice(0, 10) + 'T20:00',
    requiresRecordingConsent: row.requiresRecordingConsent ?? !row.id,
    lessonId: row.lessonId ?? '',
    practiceTarget: row.practiceTarget,
    status: row.status ?? 'OPEN',
  };
}

export function switchScope(draft: Draft, scopeType: Scope['scopeType']): Draft {
  const sameGroup = (draft.scopeType === 'CAMP') === (scopeType === 'CAMP');
  return { ...draft, scopeType, scopeId: sameGroup ? draft.scopeId : '', sectionCode: undefined };
}

export function scopeOf({ scopeType, scopeId, sectionCode }: Scope): Scope | undefined {
  if (!['TEAM', 'SECTION', 'CAMP'].includes(scopeType) || !scopeId.trim() || scopeId.length > 64)
    return;
  if (scopeType === 'SECTION') {
    if (!sectionCode?.trim() || sectionCode.length > 64) return;
    return { scopeType, scopeId: scopeId.trim(), sectionCode: sectionCode.trim() };
  }
  if (sectionCode !== undefined) return;
  return { scopeType, scopeId: scopeId.trim() };
}

function sameScope(a: Scope, b: Scope) {
  return a.scopeType === b.scopeType && a.scopeId === b.scopeId && a.sectionCode === b.sectionCode;
}

export function withinCamp(draft: Draft, camp: Pick<Schemas['CampDto'], 'startAt' | 'endAt'>) {
  const due = Date.parse(draft.dueAt + '+08:00');
  return (
    due <= Date.parse(camp.endAt) && (draft.kind !== 'CHECKIN' || due > Date.parse(camp.startAt))
  );
}

export function reviewRequired(draft: Draft, base?: Draft) {
  return !base || !sameScope(draft, base) || (draft.status === 'OPEN' && base.status !== 'OPEN');
}

export function validAudience(value?: Audience): value is Audience {
  return (
    !!value &&
    Number.isSafeInteger(value.count) &&
    value.count >= 0 &&
    typeof value.revision === 'string' &&
    /^[a-f0-9]{64}$/.test(value.revision)
  );
}

export function matchesPreview(confirmed: Preview, current: Preview) {
  return (
    sameScope(confirmed.scope, current.scope) &&
    validAudience(confirmed.audience) &&
    validAudience(current.audience) &&
    confirmed.audience.count > 0 &&
    confirmed.audience.count === current.audience.count &&
    confirmed.audience.revision === current.audience.revision
  );
}

function count(value?: number): value is number {
  return value !== undefined && Number.isInteger(value) && value >= 1 && value <= 100000;
}

function practiceTarget({
  set,
  fromCount,
  toCount,
  targetCount,
  bpm,
}: Partial<Target>): Target | undefined {
  if (
    !set?.trim() ||
    set.length > 200 ||
    !count(fromCount) ||
    !count(toCount) ||
    !count(targetCount) ||
    targetCount < fromCount ||
    targetCount > toCount ||
    (bpm !== undefined && (!Number.isFinite(bpm) || bpm < 20 || bpm > 300))
  )
    return;
  return {
    set: set.trim(),
    fromCount,
    toCount,
    targetCount,
    ...(bpm === undefined ? {} : { bpm }),
  };
}

export function assignmentBody(
  draft: Draft,
  original: Homework | undefined,
  preview: Preview | undefined,
  now: number,
) {
  const base = original && draftFrom(original, now);
  const scope = scopeOf(draft);
  if (!scope || (base?.scopeType === 'SECTION' && scope.scopeType !== 'SECTION')) return 'scope';
  if (
    reviewRequired(draft, base) &&
    (!preview ||
      !sameScope(scope, preview.scope) ||
      !validAudience(preview.audience) ||
      !preview.audience.count)
  )
    return 'audience';
  const title = draft.title.trim();
  const instructions = draft.instructions.trim();
  if (!title || title.length > 200 || !instructions || instructions.length > 20000) return 'text';
  const due = Date.parse(draft.dueAt + '+08:00');
  const dueChanged = !base || draft.dueAt !== base.dueAt;
  const reopening = draft.status === 'OPEN' && base?.status === 'CLOSED';
  if (
    !Number.isFinite(due) ||
    beijing(due) !== draft.dueAt ||
    ((dueChanged || reopening) && (dueChanged ? due : Date.parse(original!.dueAt)) <= now)
  )
    return 'due';
  const lessonId = draft.lessonId.trim();
  if ((base?.lessonId && !lessonId) || lessonId.length > 64) return 'lesson';
  const activeTarget =
    draft.kind === 'CHECKIN' && !base?.practiceTarget ? undefined : draft.practiceTarget;
  const target = activeTarget && practiceTarget(activeTarget);
  if ((activeTarget || base?.practiceTarget) && !target) return 'target';
  const { kind, requiresRecordingConsent, status } = draft;
  if (!base) {
    return {
      ...scope,
      audienceRevision: preview!.audience.revision,
      title,
      instructions,
      kind,
      dueAt: new Date(due).toISOString(),
      ...(kind === 'CHECKIN' ? {} : { requiresRecordingConsent }),
      ...(lessonId ? { lessonId } : {}),
      ...(target ? { practiceTarget: target } : {}),
    } satisfies Assignment;
  }
  if (
    base.requiresRecordingConsent !== requiresRecordingConsent ||
    (kind === 'CHECKIN' && requiresRecordingConsent)
  )
    return 'consent';
  const patch: Patch = { version: original!.version };
  if (!Number.isSafeInteger(patch.version) || patch.version < 1) return 'version';
  if (reviewRequired(draft, base)) patch.audienceRevision = preview!.audience.revision;
  if (!sameScope(scope, base)) Object.assign(patch, scope);
  if (title !== base.title) patch.title = title;
  if (instructions !== base.instructions) patch.instructions = instructions;
  if (kind !== base.kind) patch.kind = kind;
  if (dueChanged) patch.dueAt = new Date(due).toISOString();
  if (status !== base.status) patch.status = status;
  if (lessonId !== base.lessonId) patch.lessonId = lessonId;
  if (
    target &&
    JSON.stringify(target) !== JSON.stringify(practiceTarget(base.practiceTarget ?? {}))
  )
    patch.practiceTarget = target;
  return Object.keys(patch).length > 1 ? patch : 'unchanged';
}

export function keepEdits(base: Draft, draft: Draft, current: Draft): Draft {
  const merged = { ...current };
  for (const key of ['title', 'instructions', 'kind', 'dueAt', 'status'] as const)
    if (draft[key] !== base[key]) Object.assign(merged, { [key]: draft[key] });
  if (!sameScope(base, draft))
    Object.assign(merged, {
      scopeType: draft.scopeType,
      scopeId: draft.scopeId,
      sectionCode: draft.sectionCode,
    });
  if (
    draft.lessonId !== base.lessonId ||
    JSON.stringify(draft.practiceTarget) !== JSON.stringify(base.practiceTarget)
  ) {
    merged.lessonId = draft.lessonId;
    merged.practiceTarget = draft.practiceTarget;
  }
  return merged;
}

export type Member = Pick<
  Schemas['TeamMemberDto'],
  | 'teamId'
  | 'userId'
  | 'sectionCode'
  | 'sectionName'
  | 'status'
  | 'role'
  | 'createdAt'
  | 'graduatedAt'
  | 'fromYear'
  | 'toYear'
>;

export function sectionDisplay(code: string, locale: AdminLocale) {
  if (code === 'PERCUSSION') return locale === 'en' ? 'Percussion' : '打击乐';
  const match = STAGE_ROLES.find((role) => role === code);
  return match ? stageLabel(match, locale) : code;
}

export function pickLearnerCount(count: number, eligible: boolean) {
  return count + (eligible ? ' eligible ' : ' ') + (count === 1 ? 'learner' : 'learners');
}

export function sectionChoices(rows: Member[], teamId: string, now: number, locale: AdminLocale) {
  const year = new Date(now + 8 * 3600000).getUTCFullYear();
  const codes = new Map<string, string>();
  for (const m of rows) {
    if (
      m.teamId !== teamId ||
      !m.userId ||
      !m.sectionCode?.trim() ||
      m.status !== 'CONFIRMED' ||
      m.graduatedAt ||
      !['MEMBER', 'LEADER', 'SECTION_LEADER'].includes(m.role) ||
      !(Date.parse(m.createdAt) <= now) ||
      (m.fromYear != null && m.fromYear > year) ||
      (m.toYear != null && m.toYear < year)
    )
      continue;
    const name = m.sectionName?.trim();
    const label = sectionDisplay(m.sectionCode, locale);
    codes.set(
      m.sectionCode,
      name && name !== m.sectionCode && (locale !== 'en' || label === m.sectionCode) ? name : label,
    );
  }
  return [...codes].map(([value, name]) => ({
    value,
    label: name === value ? value : name + ' · ' + value,
  }));
}
