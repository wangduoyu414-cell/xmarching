import { describe, expect, it, vi } from 'vitest';
import { editableResults, resultSubmission, type ResultWorkspace } from './workspace';
import { resultValue } from './resultValue';

vi.mock('../../api', () => ({ call: vi.fn() }));
vi.mock('../../i18n', () => ({ getLocale: () => 'zh-CN' }));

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
});
