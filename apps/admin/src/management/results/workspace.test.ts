import { describe, expect, it } from 'vitest';
import {
  editableResults,
  importReceipts,
  publicationReview,
  restoreRestricted,
  resultSubmission,
  validScore,
  type ResultWorkspace,
} from './workspace';
import { resultValue } from './resultValue';

const row: ResultWorkspace['official'][number] = {
  id: 'official',
  eventId: 'event',
  showId: null,
  divisionCode: 'Junior',
  teamId: 'team',
  place: 1,
  totalScore: 90,
  award: 'GOLD',
  awardLabel: null,
  sort: 0,
  published: true,
  createdAt: '2026-12-11T10:00:00Z',
  updatedAt: '2026-12-11T10:00:00Z',
  captions: [{ code: 'MUSIC', name: { 'zh-CN': '音乐', en: 'Music' }, score: 42 }],
};
const snapshot = { official: [row], working: [row], revision: 'previous', hasDraft: false };

describe('manual results workspace', () => {
  it('uses only editable fields, without the official row id, status or sort', () => {
    const [editable] = editableResults([row]);
    expect(editable).toEqual({
      divisionCode: 'Junior',
      teamId: 'team',
      showId: null,
      place: 1,
      totalScore: 90,
      award: 'GOLD',
      awardLabel: null,
      captions: row.captions,
    });
  });
  it('supports a human-confirmed direct publication, binding the review version and a public correction notice', () => {
    const next = [{ ...row, totalScore: 91 }];
    expect(resultSubmission(snapshot, next, true, '  ').issue).toBe('reason');
    const { body } = resultSubmission(snapshot, next, true, '  复核总分  ');
    expect(body).toEqual({
      items: editableResults(next),
      published: true,
      expectedRevision: 'previous',
      correctionReason: '复核总分',
    });
    expect(row.totalScore).toBe(90);
  });
  it('keeps the prior notice out of drafts and initial releases', () => {
    expect(resultSubmission(snapshot, [row], false, '中间稿').body).toEqual({
      items: editableResults([row]),
      published: false,
      expectedRevision: 'previous',
    });
    expect(resultSubmission({ ...snapshot, official: [] }, [row], true, '遗留内容').body).toEqual({
      items: editableResults([row]),
      published: true,
      expectedRevision: 'previous',
    });
  });
  it('never silently drops invalid rows or overwrites a published event with an empty list', () => {
    expect(resultSubmission(snapshot, [], false, '').issue).toBe('items');
    expect(resultSubmission(snapshot, [row, null], true, '修订').issue).toBe('items');
    expect(resultSubmission({ ...snapshot, official: [] }, [], true, '').issue).toBe('items');
  });
  it('shows numeric caption changes even if the category name stays the same', () => {
    const revised = [{ ...row.captions[0], score: 0 }];
    expect(resultValue('captions', row.captions, 'zh-CN')).toBe('音乐 42');
    expect(resultValue('captions', revised, 'en')).toBe('Music 0');
    expect(resultValue('totalScore', row.totalScore, 'en')).toBe('90');
  });
  it('shows every translation and the exact caption code when reviewing a change', () => {
    const original = row.captions[0];
    const translated = [{ ...original, name: { ...original.name, en: 'Musicality' } }];
    const recoded = [{ ...original, code: 'TONE' }];
    expect(resultValue('captions', translated, 'zh-CN', true)).toContain('en Musicality');
    expect(resultValue('captions', recoded, 'zh-CN', true)).toContain('[TONE]');
    expect(
      resultValue('awardLabel', { 'zh-CN': '金奖', en: 'Grand prize' }, 'zh-CN', true),
    ).toContain('en Grand prize');
    expect(
      resultSubmission(snapshot, [{ ...row, captions: translated }], true, '翻译').body?.items[0]
        .captions,
    ).toEqual(translated);
    expect(
      resultSubmission(snapshot, [{ ...row, captions: recoded }], true, '代码').body?.items[0]
        .captions,
    ).toEqual(recoded);
  });
  it('binds implicit programmes in the reviewed payload, honours explicit unlinking and blocks unchanged releases', () => {
    const event: ResultWorkspace = {
      ...snapshot,
      official: [{ ...row, showId: 'existing' }],
      publication: [
        {
          name: 'Team',
          teamId: row.teamId,
          suggestedShowId: 'suggested',
          registrationStatus: 'CONFIRMED',
          mode: 'NAME',
          visible: true,
          hasResult: true,
          photoVisible: false,
          reference: null,
        },
      ],
    };
    const pending = { ...row, showId: undefined };
    expect(resultSubmission(event, [pending], true, '重复').issue).toBe('unchanged');
    expect(resultSubmission(event, [pending], false, '').body?.items[0].showId).toBe('existing');
    expect(
      resultSubmission(event, [{ ...pending, divisionCode: 'Open' }], true, '改组').body?.items[0]
        .showId,
    ).toBe('suggested');
    expect(
      resultSubmission(event, [{ ...pending, showId: null }], true, '解除').body?.items[0].showId,
    ).toBeNull();
    expect(
      resultSubmission(event, [{ ...pending, teamId: 'different' }], true, '换队').body?.items[0]
        .showId,
    ).toBeNull();
    expect(
      resultSubmission(snapshot, [{ ...row, awardLabel: { en: '' } }], true, '重复').issue,
    ).toBe('unchanged');
  });
  it('keeps the current import distinct from a later shared receipt and flags a newer draft', () => {
    const mine: NonNullable<ResultWorkspace['myImport']> = {
      receiptId: 'a',
      resultRevision: snapshot.revision,
      createdAt: row.createdAt,
      imported: 1,
      errors: [{ row: 4, code: 'SCORE', message: 'Score' }],
    };
    const shared = { ...mine, receiptId: 'b', imported: 0, errors: [] };
    const event = { ...snapshot, lastImport: shared, myImport: mine };
    expect(importReceipts(event, mine)).toEqual({
      primary: mine,
      latest: shared,
      source: 'posted',
      stale: false,
    });
    expect(importReceipts(event)).toEqual({
      primary: mine,
      latest: shared,
      source: 'mine',
      stale: false,
    });
    expect(importReceipts({ ...event, myImport: undefined })).toEqual({
      primary: shared,
      latest: undefined,
      source: 'latest',
      stale: false,
    });
    expect(importReceipts({ ...event, lastImport: mine }).latest).toBeUndefined();
    expect(importReceipts({ ...event, revision: 'new' }, mine).stale).toBe(true);
  });
  it('restores withdrawn results missing from a draft and preserves corrections to public teams', () => {
    const second = { ...row, id: 'second', teamId: 'public', place: 2 };
    const corrected = { ...second, totalScore: 91.125 };
    const withdrawn = {
      teamId: row.teamId,
      name: 'Private',
      suggestedShowId: 'suggested',
      registrationStatus: 'CONFIRMED',
      mode: 'NONE' as const,
      visible: false,
      hasResult: false,
      photoVisible: false,
      reference: null,
    };
    const event: ResultWorkspace = {
      ...snapshot,
      official: [row, second],
      working: [corrected],
      hasDraft: true,
      publication: [withdrawn, { ...withdrawn, name: 'New', teamId: 'blocked' }],
    };
    const review = publicationReview(event, event.working);
    expect(review.needsRestore).toBe(true);
    expect(resultSubmission(event, [corrected], true, '补分').issue).toBe('restore');
    const restored = restoreRestricted(event.working, review.originals);
    expect(restored).toEqual([corrected, editableResults([row])[0]]);
    expect(resultSubmission(event, restored, true, '补分').body?.items).toEqual(
      editableResults([corrected, row]),
    );
    for (const changed of [
      { totalScore: 91 },
      { place: 4 },
      { awardLabel: { en: 'Prize' } },
      { captions: [{ ...row.captions[0], name: { ...row.captions[0].name, en: 'Tone' } }] },
      { showId: 'another' },
      { divisionCode: 'Senior' },
      { teamId: 'another' },
    ]) {
      expect(resultSubmission(event, [corrected, { ...row, ...changed }], true, '补分').issue).toBe(
        'restore',
      );
    }
    for (const extra of [
      { ...row, teamId: 'blocked' },
      { ...row, divisionCode: 'Senior' },
    ])
      expect(resultSubmission(event, [...restored, extra], true, '补分').issue).toBe('restricted');
    const first = { ...event, official: [] };
    expect(resultSubmission(first, [row], true, '').issue).toBe('restricted');
    expect(resultSubmission(first, [row], false, '').body?.items).toEqual(editableResults([row]));
  });
  it('restores every private division without replacing edits to other teams', () => {
    const senior = { ...row, id: 'senior', divisionCode: 'Senior', showId: 'show', totalScore: 98 };
    const changed = { ...senior, totalScore: 99, captions: [] };
    const other = { ...row, id: 'other', teamId: 'public', place: 3 };
    const event: ResultWorkspace = {
      ...snapshot,
      official: [row, senior, other],
      publication: [
        {
          teamId: row.teamId,
          name: 'Private',
          suggestedShowId: null,
          registrationStatus: 'CONFIRMED',
          mode: 'NONE',
          visible: false,
          hasResult: true,
          photoVisible: false,
          reference: null,
        },
      ],
    };
    const before = [changed, { ...other, totalScore: 76 }];
    const review = publicationReview(event, before);
    const restored = restoreRestricted(before, review.originals);
    expect(restored).toEqual([editableResults([senior])[0], before[1], editableResults([row])[0]]);
    expect(publicationReview(event, restored).needsRestore).toBe(false);
    expect(resultSubmission(event, restored, true, '复核').body?.items).toEqual(
      editableResults([senior, before[1], row]),
    );
  });
  it('applies the same numeric bounds and precision to totals and individual scores', () => {
    for (const valid of [0, 0.001, 89.135, 999.999]) expect(validScore(valid)).toBe(true);
    for (const invalid of [1e-7, 1.0001, 1000, -0.1, NaN, Infinity, '12', null])
      expect(validScore(invalid)).toBe(false);
  });
});
