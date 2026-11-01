import { describe, expect, it } from 'vitest';
import { cleanText, pickText, sameText } from './text';

const locales = [
  { code: 'zh-CN', name: '简体中文', isDefault: true },
  { code: 'en', name: 'English', isDefault: false },
];

describe('pickText', () => {
  it('优先默认语言，没有就取第一个有内容的语言', () => {
    expect(pickText({ 'zh-CN': '新闻', en: 'News' }, 'zh-CN')).toBe('新闻');
    expect(pickText({ 'zh-CN': ' ', en: 'News' }, 'zh-CN')).toBe('News');
    expect(pickText(null, 'zh-CN')).toBe('');
  });
});

describe('cleanText', () => {
  it('每种启用的语言都提交，清空的语言提交空字符串', () => {
    expect(cleanText({ 'zh-CN': ' 标题 ', ja: '旧' }, locales)).toEqual({
      'zh-CN': '标题',
      en: '',
    });
  });
});

describe('sameText', () => {
  it('不看键的顺序，缺少的语言当作空', () => {
    expect(sameText({ 'zh-CN': 'a', en: 'b' }, { en: 'b', 'zh-CN': 'a' })).toBe(true);
    expect(sameText({ 'zh-CN': 'a', en: '' }, { 'zh-CN': 'a' })).toBe(true);
    expect(sameText({ 'zh-CN': 'a' }, { 'zh-CN': 'b' })).toBe(false);
  });
});
