import { describe, expect, it } from 'vitest';
import {
  currentSelection,
  decisionAudience,
  decisionOptions,
  receiptMatches,
  taskActions,
  taskCommand,
  type Task,
} from './tasks';

const manual: Task = {
  id: 'a',
  version: 1,
  title: '核对名单',
  status: 'OPEN',
  source: 'SYSTEM',
  refType: 'MANUAL',
  refId: 'internal',
  priority: 2,
  overdue: false,
  canProcess: true,
  availableActions: ['ASSIGN', 'DONE', 'DISMISS'],
  createdAt: '2026-12-20T22:00:00Z',
  updatedAt: '2026-12-20T22:00:00Z',
  slaDueAt: '2026-12-25T22:00:00Z',
};
const leave: Task = {
  ...manual,
  id: 'b',
  refType: 'LEAVE_REQUEST',
  availableActions: ['ASSIGN', 'DONE'],
};
const assigned: Task = { ...manual, assigneeAdminId: 'ops1' };

describe('运营台批量处理', () => {
  it('区分同来源的手工和业务待办，混选只能转交', () => {
    expect(taskActions([leave, manual])).toEqual(['ASSIGN']);
    expect(taskActions([manual, { ...manual, id: 'c' }])).toContain('DONE');
    expect(taskActions([{ ...manual, availableActions: [] }])).toEqual([]);
    expect(taskActions([{ ...leave, canProcess: false }])).toEqual(['ASSIGN']);
    expect(taskActions([])).toEqual([]);
    expect(taskCommand([manual, leave], { action: 'DONE', reason: '完成' })).toBeNull();
  });

  it('按原业务限制决定值，区分付款争议、分账结果和内容审核', () => {
    const choices = (source: Task['source'], refType: string) =>
      decisionOptions({ source, refType }).map((o) => o.value);
    expect(choices('DEAL', 'MATCHING_DISPUTE')).toEqual(['APPROVE', 'REJECT']);
    expect(choices('DEAL', 'MATCHING_SETTLEMENT')).toEqual([]);
    expect(choices('MODERATION', 'MODERATION_CASE')).toEqual(['APPROVE', 'HIDE']);
    expect(choices('MODERATION', 'COMMUNITY_APPEAL')).toEqual(['APPROVE', 'REJECT']);
    expect(choices('CONTENT', 'CONTENT_PACK')).toEqual(['APPROVE']);
    expect(choices('SYSTEM', 'LEAVE_REQUEST')).toEqual(['APPROVE', 'REJECT']);
    expect(choices('SYSTEM', 'MANUAL')).toEqual([]);
    expect(taskCommand([leave], { action: 'DONE', reason: '已核对' })).toBeNull();
    expect(taskCommand([leave], { action: 'DONE', reason: '完成', decision: 'HIDE' })).toBeNull();
  });

  it('空值不取消指派，显式取消只对已有指派的行生效', () => {
    expect(taskCommand([assigned], { action: 'ASSIGN', reason: '交接' })).toBeNull();
    expect(
      taskCommand([assigned], { action: 'ASSIGN', assigneeAdminId: '', reason: '交接' }),
    ).toBeNull();
    expect(taskCommand([manual], { action: 'UNASSIGN', reason: '撤销' })).toBeNull();
    expect(taskCommand([assigned], { action: 'UNASSIGN', reason: ' 值班调整 ' })).toEqual({
      action: 'ASSIGN',
      version: 1,
      reason: '值班调整',
      assigneeAdminId: null,
    });
    expect(taskCommand([manual], { action: 'DONE', reason: '   ' })).toBeNull();
  });

  it('按业务与本次决定标明说明的阅读对象', () => {
    const inquiry = { source: 'INQUIRY', refType: 'RESULTS_INQUIRY' } as const;
    for (const decision of ['APPROVE', 'REJECT'] as const) {
      expect(decisionAudience(leave, decision)?.audience).toContain('学生');
      expect(decisionAudience(inquiry, decision)?.audience).toContain('领队');
      expect(decisionAudience(manual, decision)).toBeUndefined();
    }
    for (const source of ['VERIFICATION', 'CLAIM'] as const) {
      const task = { source, refType: source };
      expect(decisionAudience(task, 'APPROVE')).toBeUndefined();
      expect(decisionAudience(task, 'REJECT')?.audience).toContain('申请人');
    }
    expect(decisionAudience(leave, undefined)).toBeUndefined();
    expect(
      decisionAudience({ source: 'DEAL', refType: 'MATCHING_DISPUTE' }, 'REJECT')?.audience,
    ).toBe('交易双方');
    expect(
      decisionAudience({ source: 'MODERATION', refType: 'MODERATION_CASE' }, 'HIDE')?.audience,
    ).toContain('作者');
    expect(decisionAudience(inquiry, 'APPROVE')?.label).toBe('答复正文');
    expect(decisionAudience(inquiry, 'REJECT')?.label).toBe('驳回说明');
  });

  it('切换页、变更版本、撤销操作权限后拒绝旧选项和重复编号', () => {
    for (const rows of [
      [],
      [leave],
      [assigned],
      [{ ...manual, version: 2 }],
      [{ ...manual, availableActions: [] }],
    ])
      expect(currentSelection(rows, [manual])).toEqual([]);
    expect(currentSelection([manual], [manual, manual])).toEqual([]);
    const fresh = { ...manual, title: '更新后的标题' };
    expect(currentSelection([fresh], [manual])[0]).toBe(fresh);
  });

  it('逐条核对任务、版本、处理人和实际状态', () => {
    const command = taskCommand([manual], {
      action: 'ASSIGN',
      reason: '交接',
      assigneeAdminId: 'ops1',
    })!;
    const saved = { ...assigned, version: 2 };
    expect(receiptMatches([manual], command, [saved])).toBe(true);
    for (const rows of [
      [],
      [saved, saved],
      [assigned],
      [{ ...saved, id: 'b' }],
      [{ ...saved, status: 'DONE' as const }],
      [{ ...saved, assigneeAdminId: 'ops2' }],
    ])
      expect(receiptMatches([manual], command, rows)).toBe(false);
  });
});
