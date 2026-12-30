import { describe, it, expect } from 'vitest';
import { workspaceNavigation } from './navigation';
import { workspaceMatches } from './search';
import { PERMISSIONS } from '../permission-codes';

describe('authorized workspace search', () => {
  it('resolves task words and page names across languages without changing the visible menu', () => {
    const { groups } = workspaceNavigation(() => true, '/');
    const match = (q: string) => workspaceMatches(groups, q).map((r) => r.path);
    expect(match(' 发榜  Excel ')).toEqual(['/review/results']);
    expect(match('图 片 上传')).toContain('/settings/files');
    expect(match('MEDIA library')).toEqual(['/settings/files']);
    expect(match('')).toEqual(groups.flatMap((g) => g.items.map((i) => i.path)));
  });
  it('never adds a hidden page through alias matching', () => {
    for (const grant of PERMISSIONS) {
      const { groups } = workspaceNavigation((p) => !p || p === grant, '/');
      const visible = groups.flatMap((g) => g.items.map((i) => i.path));
      for (const word of ['上传', '批改', '发榜', 'orders']) {
        expect(workspaceMatches(groups, word).every((r) => visible.includes(r.path))).toBe(true);
      }
    }
  });
});
