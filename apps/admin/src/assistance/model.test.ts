import { describe, expect, it } from 'vitest';
import { readProposal } from '@xmarching/community-ui/workspace';
import { parseDrafts } from './create';
import { createBatch, valid, type Row } from './model';

describe('工作助手清单和人工核对', () => {
  const original: Row = {
    id: 'private-id',
    title: '未选标题',
    note: '内部意见',
    suggestion: '人工安排',
    revision: 'private-version',
    fact: '待核对 · 2 人',
    stale: false,
    text: 'A > B',
  };
  const receipt = {
    batch: '12345678-1111-4111-8111-123456789abc',
    expiresAt: new Date(1800000).toISOString(),
  };
  it('批次只输出核对事实，原标识和个人意见保留在站内', () => {
    const { job } = createBatch('enrollment', [original], receipt);
    expect(job.items[0]).toEqual({
      position: 'enrollment-1',
      kind: 'text',
      label: original.fact,
      max: 600,
      row: 1,
      version: 1,
      text: '',
    });
    expect(JSON.stringify(job)).not.toMatch(/private|未选标题|内部意见|人工安排|A > B/);
  });
  it('带尖括号的原摘要可改为纯文本，拒绝混批、过期、重复和错误格式', () => {
    const { job } = createBatch('article', [original], receipt);
    const change = { row: 1, version: 1, value: '新版简述' };
    const proposal = {
      schema: 'xmarching.proposal.v1',
      work: 'article',
      locale: job.locale,
      batch: job.batch,
      changes: [change],
    };
    const read = (fields: object, now = 1) =>
      readProposal(JSON.stringify({ ...proposal, ...fields }), job, now);
    expect(read({})).toEqual([{ row: 1, kind: 'text', value: change.value }]);
    for (const bad of [
      { batch: 'wrong' },
      { work: 'course' },
      { changes: [change, change] },
      { changes: [{ ...change, value: '<b>标签</b>' }] },
    ])
      expect(() => read(bad)).toThrow();
    expect(() => read({}, 1800000)).toThrow();
    for (const value of ['重复', '多\n行', '<b>', 'a'.repeat(601), ' '])
      expect(valid(value, '重复')).toBe(false);
  });
  it('校验批量创建的地址和真实赛期', () => {
    expect(parseDrafts('article', 'one\t第一条\t要点\ntwo|第二条')).toHaveLength(2);
    expect(
      parseDrafts('event', 'first|春季赛|合奏|2028-02-29T08:00+08:00|2028-02-29T10:00+08:00')[0]
        .startAt,
    ).toBe('2028-02-29T08:00+08:00');
    for (const time of ['2027-02-29T10:00+08:00', '2027-02-28T10:00', '2027-02-28T10:00+12:00'])
      expect(() =>
        parseDrafts('event', 'first|赛事|简述|2027-02-28T08:00+08:00|' + time),
      ).toThrow();
    for (const rows of [
      'one|一\none|二',
      'two|课程|<p>内容</p>',
      'abc|标题|摘要|多余',
      Array.from({ length: 21 }, (_, i) => 'slug-' + i + '|题').join('\n'),
    ])
      expect(() => parseDrafts('course', rows)).toThrow();
  });
});
