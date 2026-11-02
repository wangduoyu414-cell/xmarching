import { describe, expect, it } from 'vitest';
import { cleanRichText } from './rich-text';

describe('富文本输出前清洗', () => {
  it('去掉脚本、事件属性和危险链接', () => {
    const html = cleanRichText(
      '<p onclick="x()">正文<script>alert(1)</script></p><a href="javascript:alert(1)">链接</a><img src="x" onerror="alert(1)">',
    );
    expect(html).not.toMatch(/script|onclick|onerror|javascript:/);
    expect(html).toContain('<p>正文</p>');
  });

  it('新窗口链接补上 rel，保留允许的格式', () => {
    expect(cleanRichText('<a href="https://a.test" target="_blank">a</a>')).toBe(
      '<a href="https://a.test" target="_blank" rel="noopener noreferrer">a</a>',
    );
    expect(cleanRichText('<h2>标题</h2><ul><li><strong>一</strong></li></ul>')).toBe(
      '<h2>标题</h2><ul><li><strong>一</strong></li></ul>',
    );
  });

  it('图片延迟加载', () => {
    expect(cleanRichText('<img src="https://cdn.test/a.png" alt="">')).toBe(
      '<img src="https://cdn.test/a.png" alt="" loading="lazy" />',
    );
  });

  it('没有配置点播域名时去掉内嵌视频', () => {
    expect(cleanRichText('<iframe src="https://video.test/1"></iframe>')).toBe('');
  });
});
