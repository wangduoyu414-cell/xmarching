import { describe, expect, it } from 'vitest';
import { editGrade, gradeFields, gradePlan, keepGradeEdits } from './review-grade';

const first = { version: 1, status: 'SUBMITTED' } as const;
const previous = { version: 2, status: 'GRADED', grade: 80, feedback: '核对第三拍' } as const;
const latest = { ...previous, version: 3, grade: 95, feedback: '节奏稳定' };

describe('首交评分与连续批阅', () => {
  it('首次填写使用开始编辑时的版本，零分有效，保存后直接继续', () => {
    const score = editGrade(first, undefined, { score: '0' });
    expect(gradePlan(first, score).action).toBe('incomplete');
    const entered = editGrade(first, score, { feedback: '  建议先分声部练习  ' });
    const plan = gradePlan(first, entered);
    expect(plan).toEqual({
      action: 'save',
      body: { version: 1, grade: 0, feedback: '建议先分声部练习' },
    });
    if (plan.action !== 'save') throw new Error('缺少评分内容');
    const saved = { ...plan.body, version: 2, status: 'GRADED' } as const;
    expect(gradePlan(saved)).toEqual({ action: 'continue' });
    expect(
      gradePlan(saved, editGrade(saved, undefined, { score: '000', feedback: entered?.feedback })),
    ).toEqual({ action: 'continue' });
    expect(gradePlan(saved, editGrade(saved, undefined, { score: '85' })).action).toBe('save');
  });

  it('未编辑时读取最新评分，已编辑时先比较，保留总评修改不改新分数', () => {
    const draft = editGrade(previous, undefined, { feedback: '建议铜管先分排' })!;
    expect(gradeFields(latest)).toEqual({ score: '95', feedback: '节奏稳定' });
    expect(gradePlan(latest).action).toBe('continue');
    expect(gradePlan(latest, draft)).toEqual({ action: 'compare' });
    expect(gradePlan(latest, keepGradeEdits(latest, draft))).toEqual({
      action: 'save',
      body: { version: 3, grade: 95, feedback: '建议铜管先分排' },
    });
    expect(draft.base.version).toBe(2);
  });

  it('只改分数时沿用最新总评，再次有新版本仍需重新核对', () => {
    const local = editGrade(previous, undefined, { score: '88', feedback: '核对第三拍  ' })!;
    const kept = keepGradeEdits(latest, local);
    expect(gradePlan(latest, kept)).toEqual({
      action: 'save',
      body: { version: 3, grade: 88, feedback: '节奏稳定' },
    });
    expect(gradePlan({ ...latest, version: 4 }, kept)).toEqual({ action: 'compare' });
  });

  it('改回原值后无需保存，明确采纳与新结果相同的草稿不重复通知', () => {
    const mine = editGrade(previous, undefined, { score: '95' })!;
    expect(editGrade(previous, mine, { score: '80' })).toBeUndefined();
    expect(gradePlan(latest, keepGradeEdits(latest, mine))).toEqual({ action: 'continue' });
    expect(gradePlan(latest, editGrade(latest, undefined, { feedback: '节奏稳定  ' }))).toEqual({
      action: 'continue',
    });
  });

  it('已被退回时禁止评分，原草稿仍可读', () => {
    const draft = editGrade(first, undefined, { score: '88', feedback: '重练第一拍' });
    expect(gradePlan({ version: 2, status: 'RETURNED' }, draft)).toEqual({ action: 'locked' });
    expect(draft?.feedback).toBe('重练第一拍');
  });

  it.each(['', '-1', '101', 'NaN'])('无效分数 %s 不发起写请求', (score) => {
    const draft = editGrade(first, undefined, { score, feedback: '完成' });
    expect(gradePlan(first, draft).action).toBe('incomplete');
  });
});
