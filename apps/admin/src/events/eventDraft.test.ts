import { describe, expect, it } from 'vitest';
import { eventDraftAccess, eventDraftFields, eventPatch, usesEventRevision } from './eventDraft';
import {
  revisionTranslationRecord,
  translationFields,
  translationReadiness,
} from '../content/translation-readiness';

const locales = [
  { code: 'zh-CN', name: '中文', isDefault: true },
  { code: 'en', name: 'English', isDefault: false },
];
const live = { version: 7, status: 'PUBLISHED' as const, deletedAt: null };
const draft = { eventVersion: 7, draftVersion: 3, baseVersion: 7, hasDraft: true };
const reviewing = { dirty: false, busy: false, conflict: false, reviewing: true };
const editing = { ...reviewing, dirty: true, reviewing: false };
const grants =
  (...actions: string[]) =>
  (code: string) =>
    code === 'event:read' || actions.includes(code);
const publisher = grants('event:publish');

describe('event revisions', () => {
  it.each(['event:content', 'event:write'])(
    'allows %s to save but not approve or reject',
    (role) => {
      const can = grants(role);
      expect(eventDraftAccess(can, draft, live, locales, editing).save).toBe(true);
      expect(eventDraftAccess(can, draft, live, locales, reviewing)).toMatchObject({
        apply: false,
        discard: false,
        save: false,
      });
    },
  );
  it('keeps read-only and publisher accounts out of editing', () => {
    for (const can of [grants(), publisher]) {
      expect(eventDraftAccess(can, draft, live, locales, editing)).toMatchObject({
        editable: false,
        save: false,
      });
    }
    expect(eventDraftAccess(grants(), draft, live, locales, reviewing)).toMatchObject({
      apply: false,
      discard: false,
    });
    expect(eventDraftAccess(publisher, draft, live, locales, reviewing)).toMatchObject({
      apply: true,
      discard: true,
      versions: { baseVersion: 7, draftVersion: 3 },
    });
  });
  it('requires a saved, matching revision, the source language and a clean review', () => {
    for (const check of [
      ...[{ dirty: true }, { busy: true }, { conflict: true }, { reviewing: false }].map((change) =>
        eventDraftAccess(publisher, draft, live, locales, { ...reviewing, ...change }),
      ),
      eventDraftAccess(publisher, { ...draft, hasDraft: false }, live, locales, reviewing),
      eventDraftAccess(publisher, draft, { ...live, version: 8 }, locales, reviewing),
      eventDraftAccess(publisher, draft, { ...live, status: 'DRAFT' }, locales, reviewing),
      eventDraftAccess(publisher, draft, { ...live, deletedAt: 'deleted' }, locales, reviewing),
      eventDraftAccess(publisher, draft, live, [locales[1]], reviewing),
    ])
      expect(check).toMatchObject({ apply: false, discard: false });
  });
  it('only lets a publisher discard a stale revision against the current live version', () => {
    const stale = { ...draft, baseVersion: 6 };
    expect(eventDraftAccess(publisher, stale, live, locales, reviewing)).toMatchObject({
      stale: true,
      apply: false,
      discard: true,
      versions: { baseVersion: 7, draftVersion: 3 },
    });
    expect(eventDraftAccess(grants('event:write'), stale, live, locales, editing).save).toBe(false);
  });
  it.each(['PUBLISHED', 'ARCHIVED'] as const)(
    'previews only a clean current revision of a %s event, including for readers',
    (status) => {
      const event = { ...live, status };
      expect(eventDraftAccess(grants(), draft, event, locales, reviewing).preview).toBe(true);
      for (const state of [editing, { ...reviewing, busy: true }, { ...reviewing, conflict: true }])
        expect(eventDraftAccess(publisher, draft, event, locales, state).preview).toBe(false);
      for (const change of [{ hasDraft: false }, { eventVersion: 8 }, { baseVersion: 4 }])
        expect(
          eventDraftAccess(publisher, { ...draft, ...change }, event, locales, reviewing).preview,
        ).toBe(false);
    },
  );
  it('checks both versions for archived events and does not grant publishing to their writers', () => {
    const archived = { ...live, status: 'ARCHIVED' as const };
    const writer = grants('event:write');
    expect(eventDraftAccess(writer, draft, archived, locales, reviewing).apply).toBe(false);
    expect(eventDraftAccess(publisher, draft, archived, locales, reviewing)).toMatchObject({
      apply: true,
      versions: { baseVersion: 7, draftVersion: 3 },
    });
    expect(
      eventDraftAccess(publisher, draft, { ...archived, version: 8 }, locales, reviewing).apply,
    ).toBe(false);
    expect(
      eventDraftAccess(publisher, { ...draft, baseVersion: 6 }, archived, locales, reviewing).apply,
    ).toBe(false);
  });
  it('preserves disabled languages and clears deleted translations without copying schedule or fees', () => {
    const initial = {
      name: { 'zh-CN': '原名', en: 'Name', fr: 'Nom' },
      summary: { en: 'Summary' },
      description: {},
      coverFileId: 'original',
    };
    const values = {
      name: { 'zh-CN': ' 新名 ', en: 'Name' },
      summary: { en: '' },
      description: {},
      cover: null,
      startAt: '2026-12-01',
      quota: 42,
      feeNote: { en: 'Unrelated' },
    };
    const fields = eventDraftFields(initial, values, locales);
    expect(fields).toEqual({
      name: { 'zh-CN': '新名', en: 'Name', fr: 'Nom' },
      summary: { 'zh-CN': '', en: '' },
      description: { 'zh-CN': '', en: '' },
      coverFileId: null,
    });
    const projected = revisionTranslationRecord(initial, fields, translationFields.EVENT, locales);
    expect(
      translationReadiness(projected, translationFields.EVENT, locales)[1].outdated.map(
        (f) => f.key,
      ),
    ).toEqual(['name']);
    expect(eventDraftFields(initial, { ...values, cover: undefined }, locales).coverFileId).toBe(
      'original',
    );
  });
  it.each(['PUBLISHED', 'ARCHIVED'] as const)(
    'keeps %s business edits separate from every copy field',
    (status) => {
      const settings = {
        sort: 0,
        allianceRole: 'HOST',
        datePrecision: 'DAY',
        registrationMode: 'CONTACT',
        feeUnit: 'PER_TEAM',
        quota: 42,
        startAt: '2026-12-01',
        notes: { en: 'Entry notes' },
      } as const;
      const values = {
        ...settings,
        name: { en: 'name' },
        summary: {},
        description: {},
        coverFileId: null,
      };
      expect(usesEventRevision(status)).toBe(true);
      expect(eventPatch({ ...live, status }, values)).toEqual({
        version: 7,
        ...settings,
      });
      expect(usesEventRevision('DRAFT')).toBe(false);
      expect(eventPatch({ ...live, status: 'DRAFT' }, values)).toEqual({ ...values, version: 7 });
    },
  );
});
