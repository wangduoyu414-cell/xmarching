import {
  feedScore,
  mixFeed,
  RankedCandidate,
  feedSection,
} from '../src/domain/ecosystem/community-ranking';
const now = new Date('2026-11-30T00:00:00Z');
describe('small explainable community ranking', () => {
  it('balances freshness, capped quality and relevant interests', () => {
    expect(feedSection({ sectionCode: { private: 'value' } }, 'BRASS')).toBe('BRASS');
    expect(feedSection(null)).toBeNull();
    expect(feedScore(now, 10, true, false, false, now)).toBeGreaterThan(
      feedScore(now, 10, false, false, false, now),
    );
    expect(feedScore(now, 0, false, false, false, now)).toBeGreaterThan(
      feedScore(new Date('2020-01-01'), 0, false, false, false, now),
    );
    expect(feedScore(now, 100000, false, false, false, now)).toBe(
      feedScore(now, 25, false, false, false, now),
    );
  });
  it('mixes types without duplicating or dropping items, and gracefully exhausts one remaining type', () => {
    const rows: RankedCandidate[] = Array.from({ length: 8 }, (_, i) => ({
      id: String(i),
      type: i < 5 ? 'QUESTION' : 'CARD',
      createdAt: now,
      score: 10 - i,
    }));
    const mixed = mixFeed(rows);
    expect(mixed.slice(0, 3).map((r) => r.type)).toEqual(['QUESTION', 'QUESTION', 'CARD']);
    expect(new Set(mixed.map((r) => r.id)).size).toBe(rows.length);
    expect(mixed).toHaveLength(rows.length);
    expect(mixFeed(rows.slice(0, 5))).toHaveLength(5);
  });
});
