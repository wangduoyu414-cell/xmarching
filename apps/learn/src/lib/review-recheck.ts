import type { Submission } from './homework';
import { gradeFields, keepGradeEdits, type GradeDraft } from './review-grade';
import type { TimingFields } from './review-timing';

export type RecheckDraft = GradeDraft & { outcome?: Submission['outcome'] };
export type PositionDraft = {
  previousId: string;
  mode: 'MANUAL' | 'BEAT';
  timing: TimingFields;
  sameSection: boolean;
  originalSeconds: string;
  currentSeconds: string;
  skip: boolean;
};

export function recheckFields(submission: Submission): RecheckDraft {
  const fields = gradeFields(submission);
  return { ...fields, base: { ...fields, version: submission.version } };
}

export function reconcileRecheck(submission: Submission, draft: RecheckDraft) {
  if (submission.outcome || submission.status === 'RETURNED') return;
  return {
    ...(keepGradeEdits(submission, draft) ?? recheckFields(submission)),
    outcome: draft.outcome,
  };
}

export function positionDecision(
  previousId: string | undefined,
  positions: PositionDraft | undefined,
  bothReady: boolean,
  confirmed: boolean,
) {
  if (!previousId) return 'unavailable';
  const match = positions?.previousId === previousId;
  if (match && positions.skip) return 'skip';
  return match && bothReady && confirmed ? 'confirmed' : 'confirm';
}

export type ReviewMedia = {
  revision: number;
  playerKey: number;
  failed: boolean;
  duration?: number;
};

export type ReviewMediaEvent = 'reset' | 'failed' | 'retry' | { loaded: boolean; duration: number };

export function reviewMedia(state: ReviewMedia, event: ReviewMediaEvent): ReviewMedia {
  if (typeof event === 'string')
    return {
      revision: state.revision + 1,
      playerKey: state.playerKey + Number(event === 'retry'),
      failed: event === 'failed',
    };
  if (!event.loaded && (state.failed || state.duration === undefined)) return state;
  return {
    ...state,
    revision: state.revision + Number(state.duration !== event.duration),
    failed: false,
    duration: event.duration,
  };
}
