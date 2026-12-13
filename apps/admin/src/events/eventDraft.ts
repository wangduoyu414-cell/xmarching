import type { Schemas } from '@xmarching/api-types';
import { revisionText, type ContentLocale, type LText } from '../content/text';
import { revisionReviewReady } from '../content/translation-readiness';

type Event = Schemas['AdminEventDto'];
export type Draft = Schemas['EventDraftViewDto'];
export interface EventCopy {
  name: LText;
  summary: LText;
  description: LText;
  cover?: { id: string; url: string | null } | null;
}

export function usesEventRevision(status: unknown) {
  return status === 'PUBLISHED' || status === 'ARCHIVED';
}

export function eventPatch(
  row: Pick<Event, 'status' | 'version'>,
  values: Omit<Schemas['EventPatchDto'], 'version'>,
): Schemas['EventPatchDto'] {
  if (row.status === 'DRAFT') return { ...values, version: row.version };
  const {
    name: _name,
    summary: _summary,
    description: _description,
    coverFileId: _cover,
    ...business
  } = values;
  return { ...business, version: row.version };
}

// Only enabled languages are editable. Preserve stored translations outside that list.
export function eventDraftFields(
  original: Draft['fields'],
  values: EventCopy,
  locales: ContentLocale[],
) {
  return {
    name: revisionText(original.name, values.name, locales),
    summary: revisionText(original.summary, values.summary, locales),
    description: revisionText(original.description, values.description, locales),
    coverFileId:
      values.cover === undefined ? (original.coverFileId ?? null) : (values.cover?.id ?? null),
  };
}

export function eventDraftAccess(
  can: (permission: string) => boolean,
  draft: Pick<Draft, 'eventVersion' | 'baseVersion' | 'draftVersion' | 'hasDraft'>,
  live: Pick<Event, 'version' | 'status' | 'deletedAt'>,
  locales: ContentLocale[],
  state: { dirty: boolean; reviewing: boolean; conflict: boolean; busy: boolean },
) {
  const stale = draft.hasDraft && draft.baseVersion !== draft.eventVersion;
  const editable = can('event:content') || can('event:write');
  const ready =
    can('event:read') &&
    !live.deletedAt &&
    usesEventRevision(live.status) &&
    revisionReviewReady(draft.eventVersion, live, locales) &&
    !state.conflict &&
    !state.busy;
  const reviewed =
    ready && draft.hasDraft && state.reviewing && !state.dirty && can('event:publish');
  return {
    stale,
    editable,
    save: ready && editable && !stale && !state.reviewing && state.dirty,
    preview: ready && draft.hasDraft && !stale && !state.dirty,
    discard: reviewed,
    apply: reviewed && !stale,
    versions: { baseVersion: draft.eventVersion, draftVersion: draft.draftVersion },
  };
}
