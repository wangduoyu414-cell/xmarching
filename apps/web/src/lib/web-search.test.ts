import { describe, expect, it } from 'vitest';
import { searchOptions } from './web-search';

describe('官网检索与学堂入口', () => {
  it('保留可公开检索的类型，拒绝无效分页值', () => {
    expect(searchOptions('公开赛', 'EVENT', '2')).toMatchObject({ type: 'EVENT', page: 2 });
    for (const invalid of ['-1', '2.5', 'abc', 'Infinity', '1e30'])
      expect(searchOptions('公开赛', 'EVENT', invalid).page).toBe(1);
    expect(searchOptions('公开赛', 'UNKNOWN', '2')).toMatchObject({ type: undefined, page: 1 });
  });

  it('学堂独有类型留在学堂查询，保留原词且只生成站内链接', () => {
    for (const type of ['LESSON', 'COURSE', 'QUESTION', 'GEAR']) {
      const q = '铜管 & #1?';
      const options = searchOptions(q, type, '2');
      expect(options.type).toBeUndefined();
      expect(options.academyHref).toBe('/learn/search?' + new URLSearchParams({ q, type }));
    }
    expect(searchOptions('X', 'TEAM', '1').academyHref).toBe('/learn/search?q=X');
  });
});
