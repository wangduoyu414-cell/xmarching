import type { Submission } from './homework';

type GradeRecord = Pick<Submission, 'grade' | 'feedback' | 'version' | 'status'>;
type Fields = { score: string; feedback: string };
export type GradeDraft = Fields & { base: Fields & { version: number } };

export function gradeFields(record: GradeRecord): Fields {
  return {
    score: record.grade == null ? '' : String(record.grade),
    feedback: record.feedback ?? '',
  };
}

function sameScore(a: string, b: string) {
  return a === b || (a !== '' && b !== '' && Number(a) === Number(b));
}

export function editGrade(
  current: GradeRecord,
  draft: GradeDraft | undefined,
  patch: Partial<Fields>,
): GradeDraft | undefined {
  const base = draft?.base ?? { ...gradeFields(current), version: current.version };
  const { score, feedback } = { ...(draft ?? base), ...patch };
  return score === base.score && feedback === base.feedback ? undefined : { score, feedback, base };
}

export function keepGradeEdits(current: GradeRecord, draft: GradeDraft) {
  const { score, feedback, base } = draft;
  return editGrade(current, undefined, {
    ...(!sameScore(score, base.score) ? { score } : {}),
    ...(feedback.trim() !== base.feedback.trim() ? { feedback } : {}),
  });
}

export function gradePlan(current: GradeRecord, draft?: GradeDraft) {
  if (current.status === 'RETURNED') return { action: 'locked' } as const;
  if (draft && draft.base.version !== current.version) return { action: 'compare' } as const;
  const saved = gradeFields(current);
  if (
    current.status === 'GRADED' &&
    (!draft ||
      (sameScore(draft.score, saved.score) && draft.feedback.trim() === saved.feedback.trim()))
  )
    return { action: 'continue' } as const;
  if (!draft) return { action: 'incomplete' } as const;
  const grade = Number(draft.score);
  const feedback = draft.feedback.trim();
  if (draft.score === '' || !Number.isFinite(grade) || grade < 0 || grade > 100 || !feedback)
    return { action: 'incomplete' } as const;
  return { action: 'save', body: { grade, feedback, version: draft.base.version } } as const;
}
