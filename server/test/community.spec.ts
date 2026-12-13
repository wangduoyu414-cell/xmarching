import { clinicExcerpt } from '../src/domain/ecosystem/community-summary';
import {
  answerScore,
  communityAnchor,
  communityText,
  computedTrust,
  cooldownReview,
  questionTerms,
  questionMatchScore,
} from '../src/domain/ecosystem/community-rules';
const config = {
  level1: 5,
  level2: 20,
  level3: 100,
  level4: 500,
  expertWeight: 300,
  teacherWeight: 200,
  memberWeight: 100,
  acceptedWeight: 200,
  endorseWeight: 150,
};
describe('community rules', () => {
  test('clinic listings label the local event day and reserve start times for live sessions', () => {
    const date = new Date('2026-12-15T17:08:22.179Z');
    expect(clinicExcerpt({ date, mode: 'ASYNC' }, 'zh-CN')).toBe('活动日期 · 2026年12月16日');
    expect(clinicExcerpt({ date, mode: 'ASYNC' }, 'en')).toBe('Event date · Dec 16, 2026');
    expect(clinicExcerpt({ date, mode: 'LIVE' }, 'zh-CN')).toBe(
      '活动日期 · 2026年12月16日 01:08 (UTC+8)',
    );
  });
  test('restricted markup and time intervals reject unsafe or invalid values', () => {
    expect(communityText('  **练习**  ')).toBe('**练习**');
    expect(communityText('  本机联调：低音号行进时气息不够，怎么练？（练习）  ')).toBe(
      '本机联调：低音号行进时气息不够，怎么练？（练习）',
    );
    for (const s of [
      '<script>alert(1)</script>',
      '[link](javascript:alert(1))',
      '＜ｓｃｒｉｐｔ＞alert(1)',
      ' ',
    ])
      expect(() => communityText(s)).toThrow();
    expect(() => communityAnchor({ startMs: 30, endMs: 20 })).toThrow();
    expect(() => communityAnchor({ startMs: 30, endMs: 50 }, 40)).toThrow();
    expect(() => communityAnchor({ startMs: 30, endMs: 50 }, 50)).not.toThrow();
  });
  test('similar questions match separated words and Chinese partial phrases', () => {
    for (const q of ['预备拍稳定 怎么练', '行进，预备拍']) {
      const terms = questionTerms(q);
      expect(questionMatchScore('如何保持行进时的预备拍稳定', terms)).toBeGreaterThan(
        questionMatchScore('预备拍', terms),
      );
      expect(questionMatchScore('长笛的保养', terms)).toBe(0);
    }
    expect(questionTerms('ＢＰＭ，120？')).toEqual(['bpm', '120']);
    expect(questionTerms('？ ，')).toEqual([]);
  });
  test('verified identities, usefulness and endorsements influence answer order', () => {
    const score = (
      persona: string,
      verificationStatus: string,
      votes = 0,
      accepted = false,
      endorsed = false,
    ) => answerScore(votes, { persona, verificationStatus }, accepted, endorsed, config);
    expect(score('EXPERT', 'VERIFIED')).toBeGreaterThan(score('TEACHER', 'VERIFIED'));
    expect(score('TEACHER', 'VERIFIED')).toBeGreaterThan(score('EXPERT', 'SELF_DECLARED'));
    expect(score('STUDENT', 'SELF_DECLARED', 1, true, true)).toBeGreaterThan(
      score('EXPERT', 'VERIFIED'),
    );
  });
  test('trust thresholds and overrides have exact boundaries', () => {
    expect([-1, 4, 5, 19, 20, 100, 500].map((p) => computedTrust(p, config, null))).toEqual([
      0, 0, 1, 1, 2, 3, 4,
    ]);
    expect(computedTrust(500, config, 0)).toBe(0);
  });
  test('result cooling applies only to judging discussion within the configured interval', () => {
    const start = new Date('2026-11-01T00:00:00Z');
    expect(cooldownReview('评委打分', start, 72, new Date(+start + 71 * 3600000))).toBe(true);
    expect(cooldownReview('ｊｕｄｇｅ 的意见', start, 72, start)).toBe(true);
    expect(cooldownReview('评委打分', start, 72, new Date(+start + 72 * 3600000))).toBe(false);
    expect(cooldownReview('合奏练习', start, 72, start)).toBe(false);
  });
});
