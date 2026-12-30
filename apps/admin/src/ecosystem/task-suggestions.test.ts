import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { exportSelection, readSuggestion, verifySelection } from './task-suggestions';

const now = Date.now();
const tasks = [2, 4, 3].map((priority, i) => ({
  id: 'internal-' + i,
  refId: 'private-ref',
  version: 2,
  title: '内部标题',
  assigneeName: '姓名',
  source: 'SCHOOL' as const,
  status: 'OPEN' as const,
  slaDueAt: new Date(now - 30_000).toISOString(),
  availableActions: ['ASSIGN'],
  priority,
}));
const job = exportSelection(tasks, now);
const reply = {
  format: 'xmarching.inbox.selection.v1',
  batch: job.batch,
  rows: [2, 3],
};
describe('本机整理待办', () => {
  it('只导出本批行号和排队字段，实际运行 Skill 并按原版本勾选', () => {
    const dir = mkdtempSync(join(tmpdir(), 'xm-inbox-'));
    const input = join(dir, 'in.json'),
      output = join(dir, 'out.json');
    const file = JSON.stringify(job);
    expect(file).not.toMatch(/internal|private|内部标题|姓名|version|assigneeName/);
    writeFileSync(input, file);
    const cli = fileURLToPath(
      new URL('../../../../.agents/skills/xmarching-inbox/scripts/select.mjs', import.meta.url),
    );
    execFileSync(process.execPath, [cli, input, output, '--overdue', '--limit', '2']);
    const rows = readSuggestion(readFileSync(output, 'utf8'), job, now);
    expect(rows).toEqual(reply.rows);
    expect(verifySelection(tasks, [...tasks].reverse(), rows)).toEqual([tasks[1], tasks[2]]);
  });
  it('不接受跨批、过期、重复、超范围或指令型回传', () => {
    for (const edit of [
      { batch: 'other' },
      { rows: [1, 1] },
      { rows: [0] },
      { rows: [1.5] },
      { rows: [4] },
      { rows: ['1'] },
      { action: 'DONE' },
    ]) {
      expect(() => readSuggestion(JSON.stringify({ ...reply, ...edit }), job, now)).toThrow();
    }
    expect(() => readSuggestion(JSON.stringify(reply), job, now + 30 * 60 * 1000)).toThrow();
    expect(readSuggestion(JSON.stringify({ ...reply, rows: [] }), job, now)).toEqual([]);
  });
  it('有一行失效时整批不应用，已过期的权限也要重查', () => {
    for (const delta of [{ version: 3 }, { availableActions: [] }, { status: 'DONE' as const }]) {
      expect(() =>
        verifySelection(tasks, [tasks[0], tasks[1], { ...tasks[2], ...delta }], [2, 3]),
      ).toThrow();
    }
    expect(() => verifySelection(tasks, tasks.slice(0, 2), [2, 3])).toThrow();
  });
});
