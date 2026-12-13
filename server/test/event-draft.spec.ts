import 'reflect-metadata';
import { JwtService } from '@nestjs/jwt';
import { Env } from '../src/config/env';
import { Principal } from '../src/domain/auth/sessions';
import { Previews } from '../src/domain/content/preview';
import { RichText } from '../src/domain/content/rich-text';
import { EventDraftFieldsDto } from '../src/domain/events/event.dto';
import {
  assertEventDraftVersion,
  eventDraftState,
  eventPreviewVersion,
  EventPreviewVersion,
  normalizeEventCopy,
} from '../src/domain/events/event-draft';
import { Events } from '../src/domain/events/events';
import { Files } from '../src/domain/files/files';
import { Event, EventEditorialDraft } from '../src/generated/prisma/client';

const editor: Principal = {
  id: 'editor',
  typ: 'admin',
  sessionId: 'session',
  permissions: ['event:content', 'file:content'],
};
const operator: Principal = { ...editor, id: 'operator', permissions: ['event:publish'] };
const actor = { adminId: editor.id, ip: 'local', ua: 'test' };
const locales = ['en', 'zh-CN'].map((code) => ({
  code,
  enabled: true,
  isDefault: code === 'en',
  fallbackChain: [],
}));
const rich = new RichText({
  get: (key: string) => (key === 'CDN_BASE_URL' ? 'https://cdn.test/public' : ''),
} as unknown as Env);
const row = {
  id: 'event',
  version: 3,
  status: 'PUBLISHED',
  deletedAt: null,
  coverFileId: null,
  name: { en: 'Live', 'zh-CN': '赛事' },
  summary: {},
  description: {},
} as unknown as Event;
const fields = { name: { en: 'Revision' }, summary: {}, description: { en: '<p>Revised</p>' } };
const versions = { baseVersion: 3, draftVersion: 0 };

test('public and archived event edits retain untouched languages, sanitize HTML and cannot carry operational data', () => {
  const state = eventDraftState({ ...row, status: 'ARCHIVED' }, null);
  const cleaned = normalizeEventCopy(
    {
      ...fields,
      description: { en: '<p>Revised</p><script>alert(1)</script>' },
    },
    locales,
    rich,
    state.fields,
  );
  expect(cleaned.name).toEqual({ en: 'Revision', 'zh-CN': '赛事' });
  expect(cleaned.description).toEqual(fields.description);
  for (const input of [
    { ...fields, quota: 5 },
    { ...fields, status: 'PUBLISHED' },
  ])
    expect(() => normalizeEventCopy(input, locales, rich)).toThrow('FORBIDDEN');
  expect(() => normalizeEventCopy({ ...fields, name: { en: ' ' } }, locales, rich)).toThrow(
    'VALIDATION_FAILED',
  );
  expect(() => eventDraftState({ ...row, status: 'DRAFT' }, null)).toThrow(
    'INVALID_STATE_TRANSITION',
  );
  expect(() => eventDraftState({ ...row, deletedAt: new Date() }, null)).toThrow('NOT_FOUND');
});

test('a superseded draft can only be discarded against the current event and exact draft revisions', () => {
  const draft = { baseVersion: 2, draftVersion: 4, fields } as unknown as EventEditorialDraft;
  const state = eventDraftState(row, draft);
  const current = { baseVersion: row.version, draftVersion: 4 };
  for (const action of ['apply', 'save', 'discard'] as const) {
    expect(() => assertEventDraftVersion(state, draft as typeof current, action)).toThrow(
      'VERSION_CONFLICT',
    );
    expect(() => assertEventDraftVersion(state, versions, action)).toThrow('VERSION_CONFLICT');
    if (action !== 'discard')
      expect(() => assertEventDraftVersion(state, current, action)).toThrow('VERSION_CONFLICT');
  }
  expect(() => assertEventDraftVersion(state, current, 'discard')).not.toThrow();
  const cleared = eventDraftState(row, {
    ...draft,
    fields: null,
    baseVersion: null,
    draftVersion: 5,
  });
  expect(cleared).toMatchObject({ hasDraft: false, baseVersion: 3, draftVersion: 5 });
  expect(() => assertEventDraftVersion(cleared, current, 'save')).toThrow('VERSION_CONFLICT');
  expect(() => assertEventDraftVersion(cleared, cleared, 'apply')).toThrow(
    'INVALID_STATE_TRANSITION',
  );
});

test('stale event copy cannot get a new preview even with the current version numbers', () => {
  const expired = { draftVersion: 7, baseVersion: row.version - 1 };
  const current = { eventVersion: row.version, draftVersion: expired.draftVersion };
  expect(() => eventPreviewVersion(row, expired, current)).toThrow('VERSION_CONFLICT');
  expect(() => eventPreviewVersion(row, expired, {})).toThrow('VERSION_CONFLICT');
  const cleared = { draftVersion: 8, baseVersion: null };
  expect(eventPreviewVersion(row, cleared, {})).toEqual({ ...current, draftVersion: 8 });
  expect(() => eventPreviewVersion(row, cleared, current)).toThrow('VERSION_CONFLICT');
  expect(() => eventPreviewVersion({ ...row, deletedAt: new Date() }, null, {})).toThrow(
    'NOT_FOUND',
  );
});

function fixture() {
  let draft: EventEditorialDraft | null = null;
  const file = {
    id: 'image',
    objectKey: 'image.png',
    ownerId: 'other',
    ownerType: 'ADMIN',
    status: 'READY',
    purpose: 'CONTENT_IMAGE',
    bucket: 'PUBLIC',
    mime: 'image/png',
  };
  const tx = {
    $queryRaw: jest.fn(),
    event: {
      findUnique: async () => row,
      update: jest.fn().mockResolvedValue({ ...row, version: 4, ...fields }),
    },
    locale: { findMany: async () => locales },
    file: {
      findUnique: async () => file,
      findFirst: async () => (file.status === 'READY' ? file : null),
    },
    eventEditorialDraft: {
      findUnique: async () => draft,
      upsert: jest.fn(async ({ create }: { create: EventEditorialDraft }) => {
        draft = create;
        return draft;
      }),
    },
  };
  const translations = { prepareAuto: jest.fn(), wake: jest.fn() };
  const service = Object.assign(Object.create(Events.prototype), {
    db: { client: { ...tx, $transaction: (fn: (client: typeof tx) => unknown) => fn(tx) } },
    audit: { write: jest.fn() },
    files: Object.create(Files.prototype) as Files,
    presentation: { fileRef: async () => null },
    validate: jest.fn(),
    changes: { changed: jest.fn() },
    translations,
    view: async (value: Event) => value,
    rich,
  }) as Events;
  return { file, service, tx, translations };
}

test('preview issuance pins the reviewed version and signed event links expire at 30 minutes', async () => {
  const { service } = fixture();
  const saved = await service.saveDraft(row.id, { ...versions, fields }, editor, actor);
  const expected = { eventVersion: saved.eventVersion, draftVersion: saved.draftVersion };
  const detail = jest.fn((id: string, _lang: string, version: EventPreviewVersion) =>
    service.previewRow(id, version),
  );
  const previews = Object.assign(Object.create(Previews.prototype), {
    jwt: new JwtService(),
    admins: { me: async () => ({ permissions: ['event:read'] }) },
    env: { get: () => 'test-preview-secret' },
    events: service,
    publicEvents: { detail },
  }) as Previews;
  const now = Date.UTC(2030, 0, 1);
  const clock = jest.spyOn(Date, 'now').mockReturnValue(now);
  try {
    const { token, expiresAt } = await previews.issue('event', row.id, operator, expected);
    expect(+expiresAt).toBe(now + 30 * 60_000);
    clock.mockReturnValue(+expiresAt - 1);
    await expect(previews.view('event', row.id, token, 'en')).resolves.toMatchObject({
      name: saved.fields.name,
    });
    clock.mockReturnValue(+expiresAt);
    await expect(previews.view('event', row.id, token, 'en')).rejects.toThrow('UNAUTHENTICATED');
    expect(detail).toHaveBeenCalledTimes(1);
    await service.discardDraft(row.id, saved, operator, actor);
    await expect(previews.issue('event', row.id, operator, expected)).rejects.toThrow(
      'VERSION_CONFLICT',
    );
    await expect(
      previews.issue('event', row.id, operator, { eventVersion: row.version - 1 }),
    ).rejects.toThrow('VERSION_CONFLICT');
  } finally {
    clock.mockRestore();
  }
});

test('approving event copy leaves registration data and unrelated translations alone', async () => {
  const { service, tx, translations } = fixture();
  const saved = await service.saveDraft(row.id, { ...versions, fields }, editor, actor);
  expect(translations.prepareAuto).not.toHaveBeenCalled();
  await service.applyDraft(row.id, saved, operator, actor);
  const data = tx.event.update.mock.calls[0][0].data;
  expect(Object.keys(data).sort()).toEqual([
    'coverFileId',
    'description',
    'name',
    'summary',
    'translationMeta',
    'updatedBy',
    'version',
  ]);
  expect(translations.prepareAuto).toHaveBeenCalledWith(tx, 'EVENT', row.id, actor, [
    'name',
    'summary',
    'description',
  ]);
});

test.each<[string, EventDraftFieldsDto]>([
  ['cover', { ...fields, coverFileId: 'image' }],
  ['inline', { ...fields, description: { en: '<img src="https://cdn.test/public/image.png">' } }],
])(
  '%s images require a permitted source and must still be ready when approved',
  async (_kind, copy) => {
    const { file, service, tx } = fixture();
    const save = () => service.saveDraft(row.id, { ...versions, fields: copy }, editor, actor);
    await expect(save()).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(tx.eventEditorialDraft.upsert).not.toHaveBeenCalled();
    file.ownerId = editor.id;
    const saved = await save();
    expect(saved).toMatchObject({ eventVersion: row.version, draftVersion: 1, hasDraft: true });
    const token = await service.previewVersion(row.id);
    await expect(service.previewRow(row.id, token)).resolves.toMatchObject({
      name: saved.fields.name,
    });
    await expect(service.previewRow(row.id, { ...token, draftVersion: 0 })).rejects.toMatchObject({
      code: 'VERSION_CONFLICT',
    });
    await expect(service.applyDraft(row.id, saved, editor, actor)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(service.discardDraft(row.id, saved, editor, actor)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    file.status = 'DELETED';
    await expect(service.applyDraft(row.id, saved, operator, actor)).rejects.toMatchObject({
      code: 'FILE_NOT_READY',
    });
    expect(tx.event.update).not.toHaveBeenCalled();
    expect(tx.eventEditorialDraft.upsert).toHaveBeenCalledTimes(1);
  },
);
