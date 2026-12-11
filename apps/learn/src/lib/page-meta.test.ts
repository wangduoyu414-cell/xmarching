import { afterEach, describe, expect, it, vi } from 'vitest';
import { courseMetadata, lessonMetadata, shortText } from './page-meta';

afterEach(() => {
  vi.unstubAllGlobals();
});

function answer(status: number, body: unknown) {
  return vi.fn(async () => new Response(JSON.stringify(body), { status }));
}

describe('分享卡片的描述（B4）', () => {
  it('合并空白；不超过 80 个字原样返回', () => {
    expect(shortText('  先把气息\n  放稳，再吹长音。 ')).toBe('先把气息 放稳，再吹长音。');
    expect(shortText(null)).toBe('');
  });

  it('按字截取前 80 个，截断时加省略号', () => {
    const long = '长'.repeat(81);
    expect(shortText(long)).toBe(`${'长'.repeat(80)}…`);
    expect(Array.from(shortText('🎺'.repeat(90))).length).toBe(81);
  });
});

describe('课时页、课程页的标题（B4）', () => {
  it('课时页：课时名 · 课程名，描述取课时摘要，不带 Cookie', async () => {
    const fetchMock = answer(200, {
      data: { title: '气息控制', summary: '吸到腰两侧鼓起来。', course: { title: '小号长音入门' } },
    });
    vi.stubGlobal('fetch', fetchMock);
    await expect(lessonMetadata('l 1')).resolves.toEqual({
      title: '气息控制 · 小号长音入门',
      description: '吸到腰两侧鼓起来。',
      openGraph: { title: '气息控制 · 小号长音入门', description: '吸到腰两侧鼓起来。' },
    });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/api\/v1\/lessons\/l%201$/);
    expect(new Headers(init.headers).has('cookie')).toBe(false);
  });

  it('课程页：课程名；没有摘要时用介绍，都没有就不给描述', async () => {
    vi.stubGlobal(
      'fetch',
      answer(200, { data: { title: '小号长音入门', summary: '', description: '十二节课。' } }),
    );
    await expect(courseMetadata('long-tone')).resolves.toMatchObject({
      title: '小号长音入门',
      description: '十二节课。',
    });
    vi.stubGlobal(
      'fetch',
      answer(200, { data: { title: '小号长音入门', summary: '', description: '' } }),
    );
    await expect(courseMetadata('long-tone')).resolves.toEqual({
      title: '小号长音入门',
      openGraph: { title: '小号长音入门' },
    });
  });

  it('取不到就用根布局的默认标题：接口报错、网络断了、没有标题', async () => {
    vi.stubGlobal('fetch', answer(404, { error: { code: 'NOT_FOUND' } }));
    await expect(lessonMetadata('x')).resolves.toEqual({});
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('fetch failed');
      }),
    );
    await expect(lessonMetadata('x')).resolves.toEqual({});
    vi.stubGlobal('fetch', answer(200, { data: { summary: '只有摘要' } }));
    await expect(courseMetadata('x')).resolves.toEqual({});
  });
});
