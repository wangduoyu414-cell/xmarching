import {
  companionDay,
  companionPlain,
  companionTerms,
  companionScore,
} from '../src/domain/ecosystem/companion-rules';
import { Env } from '../src/config/env';
import { CompanionProviders } from '../src/infra/companion-provider';
test('retrieval terms omit question filler and quota day uses Beijing midnight', () => {
  expect(companionTerms('长音练习要注意什么？')).toContain('长音');
  expect(companionTerms('双吐练习')).toContain('双吐');
  const terms = companionTerms('请问如何练习预备拍？');
  expect(terms).not.toContain('请问');
  expect(terms).not.toContain('练习');
  expect(companionScore('预备拍练习', terms)).toBeGreaterThan(0);
  expect(companionPlain('<b>预备拍</b>')).toBe('预备拍');
  expect(companionDay(new Date('2026-11-28T17:00:00Z')).toISOString()).toBe(
    '2026-11-28T16:00:00.000Z',
  );
});
test('mock model refuses outside course scope and does not invent unsupported answers', async () => {
  const model = new CompanionProviders({ get: () => 'MOCK' } as unknown as Env).model;
  expect(
    (
      await model.generate({
        question: 'unrelated',
        sources: [],
        courseOnly: true,
        scopeMatched: false,
      })
    ).status,
  ).toBe('OUT_OF_SCOPE');
  const missing = await model.generate({
    question: 'unknown',
    sources: [],
    courseOnly: false,
    scopeMatched: false,
  });
  expect(missing.answer).toContain('不知道');
  expect(missing.sourceIds).toEqual([]);
});
