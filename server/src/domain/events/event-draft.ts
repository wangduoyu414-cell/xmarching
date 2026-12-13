import { BizException } from '../../common/errors/biz.exception';
import { Locale, LText, validateLText } from '../../common/i18n';
import { Event, EventEditorialDraft } from '../../generated/prisma/client';
import { RichText } from '../content/rich-text';
import { EVENT_COPY_FIELDS, EventDraftFieldsDto, EventDraftVersionDto } from './event.dto';

export type EventPreviewVersion = { eventVersion: number; draftVersion: number };

/** Check the reviewer's snapshot when signing and the signed versions on each preview read. */
export function eventPreviewVersion(
  row: Pick<Event, 'deletedAt' | 'version'>,
  draft: Pick<EventEditorialDraft, 'draftVersion' | 'baseVersion'> | null,
  expected: Partial<EventPreviewVersion>,
): EventPreviewVersion {
  if (row.deletedAt) throw new BizException('NOT_FOUND');
  const eventVersion = row.version;
  const draftVersion = draft?.draftVersion ?? 0;
  if (
    (draft && draft.baseVersion !== null && draft.baseVersion !== eventVersion) ||
    (expected.eventVersion !== undefined && expected.eventVersion !== eventVersion) ||
    (expected.draftVersion !== undefined && expected.draftVersion !== draftVersion)
  )
    throw new BizException('VERSION_CONFLICT');
  return { eventVersion, draftVersion };
}

export function eventCopy(row: Event): EventDraftFieldsDto {
  return {
    name: row.name as LText,
    summary: row.summary as LText,
    description: row.description as LText,
    coverFileId: row.coverFileId,
  };
}

export function eventDraftState(row: Event, draft: EventEditorialDraft | null) {
  if (row.deletedAt) throw new BizException('NOT_FOUND');
  // Archived events still have a public detail page.
  if (row.status === 'DRAFT') throw new BizException('INVALID_STATE_TRANSITION');
  return {
    eventVersion: row.version,
    baseVersion: draft?.baseVersion ?? row.version,
    draftVersion: draft?.draftVersion ?? 0,
    hasDraft: !!draft?.fields,
    fields: draft?.fields ? (draft.fields as unknown as EventDraftFieldsDto) : eventCopy(row),
  };
}

export function assertEventDraftVersion(
  state: ReturnType<typeof eventDraftState>,
  input: EventDraftVersionDto,
  action: 'save' | 'apply' | 'discard',
) {
  if (
    input.baseVersion !== state.eventVersion ||
    input.draftVersion !== state.draftVersion ||
    (action !== 'discard' && state.baseVersion !== state.eventVersion)
  )
    throw new BizException('VERSION_CONFLICT', 409, {
      version: state.eventVersion,
      baseVersion: state.baseVersion,
      draftVersion: state.draftVersion,
    });
  if (action !== 'save' && !state.hasDraft) throw new BizException('INVALID_STATE_TRANSITION');
}

export function normalizeEventCopy(
  fields: EventDraftFieldsDto,
  locales: Locale[],
  rich: RichText,
  previous?: EventDraftFieldsDto,
) {
  if (Object.keys(fields).some((key) => !(EVENT_COPY_FIELDS as readonly string[]).includes(key)))
    throw new BizException('FORBIDDEN');
  for (const key of ['name', 'summary', 'description'] as const)
    validateLText(fields[key], locales, false, key);
  const name = { ...previous?.name, ...fields.name };
  validateLText(name, locales, true, 'name');
  return {
    name,
    summary: { ...previous?.summary, ...fields.summary },
    description: rich.localized({ ...previous?.description, ...fields.description }),
    coverFileId:
      fields.coverFileId === undefined ? (previous?.coverFileId ?? null) : fields.coverFileId,
  };
}
