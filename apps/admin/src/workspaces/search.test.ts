import { describe, it, expect } from 'vitest';
import { workspaceNavigation } from './navigation';
import { workspaceMatches } from './search';
import { PERMISSIONS } from '../permission-codes';

describe('authorized workspace search', () => {
  it('resolves task words and page names across languages without changing the visible menu', () => {
    const { groups } = workspaceNavigation(() => true, '/');
    const match = (q: string) => workspaceMatches(groups, q, () => true).map((r) => r.path);
    expect(match(' 发榜  Excel ')).toEqual(['/review/results']);
    expect(match('图 片 上传')).toContain('/settings/files');
    expect(match('MEDIA library')).toEqual(['/settings/files']);
    expect(match('退款 对账')).toEqual(['/revenue']);
    expect(match('流水 发生日')).toEqual(['/revenue']);
    expect(match('补办清单')).toEqual(['/events/registrations']);
    const carousel = workspaceMatches(groups, '轮播', () => true);
    expect(carousel.map((result) => result.name[0])).toEqual(['焦点轮播', '编辑焦点轮播']);
    expect(match('改稿回执')).toEqual(['/content/daily?tab=article']);
    for (const [original, current] of [
      ['首页轮播', '焦点轮播'],
      ['合作方 Logo', '合作方标志'],
      ['统计数字', '联盟数字'],
    ] as const) {
      const [result] = workspaceMatches(groups, original, () => true);
      expect(result?.name[0]).toBe(current);
      expect(match(original)).toEqual(match(current));
    }
    expect(match('')).toEqual(groups.flatMap((g) => g.items.map((i) => i.path)));
  });
  it('resolves editing tasks only in authorized sections and keeps the original page list', () => {
    const paths = (grants: string[], term: string) => {
      const can = (key?: string) => !key || grants.includes(key);
      const { groups } = workspaceNavigation(can, '/content/daily');
      return workspaceMatches(groups, term, can).map((r) => r.path);
    };
    const editor = ['editor:access', 'article:read', 'article:content'];
    expect(paths(editor, '批量改稿')).toEqual(['/content/daily?tab=article']);
    expect(paths(['article:read', 'article:content'], '批量改稿')).toEqual([]);
    expect(paths(['editor:access', 'article:read'], '批量改稿')).toEqual([]);
    expect(paths(editor, '学习营展示位置')).toEqual([]);
    expect(paths(['editor:access', 'article:read', 'article:publish'], '学习营展示位置')).toEqual([
      '/content/daily?tab=article',
    ]);
    expect(paths(editor, '合作方 Logo')).toEqual([]);
    expect(paths([...editor, 'catalog:content'], '合作方 Logo')).toEqual([
      '/content/daily?tab=partners',
    ]);
    expect(paths(editor, '')).not.toContain('/content/daily?tab=article');
  });
  it('never adds a hidden page through alias matching', () => {
    for (const grant of PERMISSIONS) {
      const { groups } = workspaceNavigation((p) => !p || p === grant, '/');
      const visible = groups.flatMap((g) => g.items.map((i) => i.path));
      for (const word of [
        '上传',
        '批改',
        '发榜',
        'orders',
        '退款',
        '回执',
        '对账',
        '首页轮播',
        '补办清单',
      ]) {
        expect(
          workspaceMatches(groups, word, (key) => key === grant).every((r) =>
            visible.includes(r.path),
          ),
        ).toBe(true);
      }
    }
  });
});
