import { describe, expect, it } from 'vitest';
import { actionableTasks, collectHomeworkPages, collectPages, taskLabel } from './homework-pages';

describe('作业分页与待办', () => {
  it('线下确认后不再待交，等待监护决定和线下示范各有状态', () => {
    const assignments = ['PENDING', 'REQUIRED', 'OFFLINE', 'OFFLINE_DONE'].map(
      (recordingConsent) => ({ dueAt: '2027-01-01', recordingConsent }),
    );
    expect(
      actionableTasks(assignments, 0).map((h) => taskLabel(undefined, h.recordingConsent)),
    ).toEqual(['等家长确认', '需家长确认', '线下示范']);
    expect(taskLabel('RETURNED', 'APPROVED')).toBe('要重交');
  });
  it('多页作业保留最早交的提交，按 id 去重', async () => {
    const rows = Array.from({ length: 201 }, (_, i) => ({ id: String(201 - i) }));
    const result = await collectPages(async (page) => ({
      items: rows.slice((page - 1) * 100, page * 100),
      total: 201,
    }));
    expect(result.total).toBe(201);
    expect(result.items.at(-1)?.id).toBe('1');
    const overlap = await collectPages(async (page) => ({
      items: page === 1 ? [{ id: 'a' }, { id: 'b' }] : [{ id: 'b' }, { id: 'c' }],
      total: 4,
    }));
    expect(overlap.items).toHaveLength(3);
  });
  it('请求失败或分页停滞会明确报错', async () => {
    await expect(collectPages(async () => ({ items: [], total: 3 }))).rejects.toThrow();
    await expect(
      collectPages(async () => {
        throw new Error('离线');
      }),
    ).rejects.toThrow('离线');
  });
  it('读取 101 份作业期间新增提交会从第一页重读，保留最早和最新提交', async () => {
    const rows = Array.from({ length: 101 }, (_, i) => ({ id: String(101 - i) }));
    const pages: number[] = [];
    const loaded = await collectHomeworkPages(async (page) => {
      pages.push(page);
      if (page === 2 && rows.length === 101) rows.unshift({ id: '102' });
      return { items: rows.slice((page - 1) * 100, page * 100), total: rows.length };
    });
    expect(pages).toEqual([1, 2, 1, 2]);
    expect(loaded.items).toEqual(rows);
    expect(loaded.total).toBe(102);
  });
  it('总数不变但记录跨页重叠时限次重读，持续变化不显示过小的待评人数', async () => {
    const pages: number[] = [];
    await expect(
      collectHomeworkPages(async (page) => {
        pages.push(page);
        return {
          items: page === 1 ? [{ id: 'a' }, { id: 'b' }] : [{ id: 'b' }, { id: 'c' }],
          total: 4,
        };
      }),
    ).rejects.toThrow('列表已变化');
    expect(pages).toEqual([1, 2, 1, 2]);
  });
  it('离开批改页面后终止分页和重读', async () => {
    const controller = new AbortController();
    const pages: number[] = [];
    await expect(
      collectHomeworkPages(async (page) => {
        pages.push(page);
        controller.abort();
        return { items: [{ id: 'a' }], total: 2 };
      }, controller.signal),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(pages).toEqual([1]);
  });
  it('退回优先，已点评或已过期不混入待办', () => {
    const task = (submissionStatus?: string, dueAt = '2026-12-12') => ({ dueAt, submissionStatus });
    const rows = actionableTasks(
      [task('GRADED'), task('SUBMITTED'), task('RETURNED', '2026-12-08'), task(), task('RETURNED')],
      Date.parse('2026-12-10'),
    );
    expect(rows.map((t) => taskLabel(t.submissionStatus))).toEqual(['要重交', '待交', '已交']);
  });
});
