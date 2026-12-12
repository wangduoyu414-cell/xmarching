import { describe, expect, it } from 'vitest';
import { isLearnPath } from '../lib/account-rules';
import { localPath } from './href';

describe('官网与学堂跨应用跳转', () => {
  it.each(['/learn', '/learn?tab=new', '/learn#main', '/learn/join/TEAM'])('保留 %s', (target) => {
    expect(isLearnPath(target)).toBe(true);
    for (const prefix of ['/zh-cn', '/zh-TW', '/en', '/fr']) {
      const path = localPath(prefix + target);
      expect(path).toBe(target);
      expect(isLearnPath(path)).toBe(true);
    }
  });
  it('官网学堂介绍页和文章保持站内导航', () => {
    expect(isLearnPath(localPath('/zh-cn/learning'))).toBe(false);
    expect(isLearnPath(localPath('/en/learning/news'))).toBe(false);
  });
});
