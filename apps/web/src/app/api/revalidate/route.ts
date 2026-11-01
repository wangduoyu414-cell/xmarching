import { timingSafeEqual } from 'node:crypto';
import { revalidateTag } from 'next/cache';
import { NextResponse, type NextRequest } from 'next/server';

function sameSecret(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * 后台内容变化后，后端调用这里让对应缓存标签失效（协作文档 §5.12）：
 * POST /api/revalidate，请求头 X-Revalidate-Secret，请求体 { "tags": ["articles", "article:slug"] }
 */
export async function POST(request: NextRequest) {
  const secret = process.env.REVALIDATE_SECRET;
  if (!secret || !sameSecret(request.headers.get('x-revalidate-secret') ?? '', secret)) {
    return NextResponse.json(
      { error: { code: 'UNAUTHENTICATED', message: 'Invalid secret' } },
      { status: 401 },
    );
  }
  const body = (await request.json().catch(() => null)) as { tags?: unknown } | null;
  const tags = Array.isArray(body?.tags)
    ? [
        ...new Set(
          body.tags.filter(
            (tag): tag is string => typeof tag === 'string' && tag.length > 0 && tag.length <= 200,
          ),
        ),
      ]
    : [];
  if (tags.length === 0) {
    return NextResponse.json(
      { error: { code: 'VALIDATION_FAILED', message: 'tags is required' } },
      { status: 400 },
    );
  }
  // 编辑在后台改完内容，下一次打开页面就要看到新内容，所以不返回旧缓存
  for (const tag of tags) revalidateTag(tag, { expire: 0 });
  return NextResponse.json({ data: { revalidated: tags } });
}
