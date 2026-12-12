import { describe, expect, it } from 'vitest';
import {
  changedSourceFields,
  translationFields,
  translationReadiness,
  revisionTranslationRecord,
  revisionReviewReady,
} from './translation-readiness';
const locales = [
  { code: 'zh-CN', name: '中文', isDefault: true },
  { code: 'en', name: 'English', isDefault: false },
];
const fields = translationFields.ARTICLE;

describe('language readiness from saved service metadata', () => {
  it('cannot confirm a revision without a known source language and matching live version', () => {
    expect(revisionReviewReady(3, { version: 3 }, [])).toBe(false);
    expect(revisionReviewReady(3, { version: 3 }, [locales[1]])).toBe(false);
    expect(revisionReviewReady(3, undefined, locales)).toBe(false);
    expect(revisionReviewReady(3, { version: 4 }, locales)).toBe(false);
    expect(revisionReviewReady(3, { version: 3 }, locales)).toBe(true);
  });
  it('projects a saved source revision as outdated without clearing manual protection or mutating the live record', () => {
    const record = {
      title: { 'zh-CN': '3月7日', en: 'March 7' },
      content: { 'zh-CN': '正文', en: 'Body' },
      translationMeta: { en: { fields: { title: { reviewed: true, outdated: false } } } },
    };
    const before = structuredClone(record);
    const projected = revisionTranslationRecord(
      record,
      { title: { 'zh-CN': '3月8日', en: 'March 7' } },
      fields,
      locales,
    );
    const en = translationReadiness(projected, fields, locales)[1];
    expect(en.outdated.map((field) => field.key)).toEqual(['title']);
    expect(en.protectedFields.map((field) => field.key)).toContain('title');
    expect(record).toEqual(before);
  });
  it('projects revised manual translation as reviewed, retains unrelated stale fields, and reports missing text', () => {
    const record = {
      title: { 'zh-CN': '新日程', en: 'Old schedule' },
      content: { 'zh-CN': '正文', en: 'Old body' },
      summary: { 'zh-CN': '摘要', en: 'Summary' },
      translationMeta: { en: { reviewed: false, outdated: true } },
    };
    const projected = revisionTranslationRecord(
      record,
      { title: { 'zh-CN': '新日程', en: 'New schedule' }, summary: { 'zh-CN': '摘要', en: '' } },
      fields,
      locales,
    );
    const en = translationReadiness(projected, fields, locales)[1];
    expect(en.protectedFields.map((field) => field.key)).toEqual(['title']);
    expect(en.outdated.map((field) => field.key)).toContain('content');
    expect(en.missing.map((field) => field.key)).toEqual(['summary']);
  });
  it('keeps manual protection and source staleness visible together after a date change', () => {
    const record = {
      title: { 'zh-CN': '3 月 8 日', en: 'March 7' },
      content: { 'zh-CN': '比赛', en: 'Event' },
      translationMeta: {
        en: {
          reviewed: true,
          outdated: true,
          fields: {
            title: { reviewed: true, outdated: true },
            content: { reviewed: true, outdated: false },
          },
        },
      },
    };
    const en = translationReadiness(record, fields, locales)[1];
    expect(en.outdated.map((field) => field.key)).toEqual(['title']);
    expect(en.protectedFields.map((field) => field.key)).toEqual(['title', 'content']);
    expect(en.machine).toEqual([]);
  });
  it('finds missing required text and missing optional source text without inventing empty-field gaps', () => {
    const record = {
      title: { 'zh-CN': '公告', en: 'Notice' },
      summary: { 'zh-CN': '摘要' },
      content: { 'zh-CN': '正文' },
    };
    expect(
      translationReadiness(record, fields, locales)[1].missing.map((field) => field.key),
    ).toEqual(['summary', 'content']);
    expect(
      translationReadiness({ ...record, summary: {} }, fields, locales)[1].missing.map(
        (field) => field.key,
      ),
    ).toEqual(['content']);
  });
  it('reports only unreviewed fields as needing review and never treats missing text as protected', () => {
    const record = {
      title: { 'zh-CN': '标题', en: 'Title' },
      content: { 'zh-CN': '正文' },
      translationMeta: {
        en: {
          reviewed: true,
          fields: { title: { source: 'MACHINE', reviewed: false, outdated: false } },
        },
      },
    };
    const en = translationReadiness(record, fields, locales)[1];
    expect(en.machine.map((field) => field.key)).toEqual(['title']);
    expect(en.protectedFields).toEqual([]);
    expect(en.missing.map((field) => field.key)).toEqual(['content']);
  });
  it('detects unsaved source edits without mistaking a target edit or an unloaded form for a source change', () => {
    const record = { title: { 'zh-CN': '3 月 7 日', en: 'March 7' } };
    expect(
      changedSourceFields(
        record,
        { title: { 'zh-CN': '3 月 8 日', en: 'March 7' } },
        fields,
        'zh-CN',
      ).map((field) => field.key),
    ).toEqual(['title']);
    expect(
      changedSourceFields(
        record,
        { title: { 'zh-CN': '3 月 7 日', en: '7 March' } },
        fields,
        'zh-CN',
      ),
    ).toEqual([]);
    expect(changedSourceFields(record, {}, fields, 'zh-CN')).toEqual([]);
  });
  it('supports aggregate status from older metadata without clearing server warnings', () => {
    const record = {
      title: { en: 'Title' },
      content: { en: 'Text' },
      translationStatus: { en: 'OUTDATED' },
    };
    expect(
      translationReadiness(record, fields, locales)[1].outdated.map((field) => field.key),
    ).toEqual(['title', 'content']);
  });
});
