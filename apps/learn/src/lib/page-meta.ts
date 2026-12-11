/**
 * 课程页、课时页的标题和描述（B4），给浏览器标签和分享卡片用。只在服务端用。
 * 用匿名请求取公开信息、不转发用户 Cookie：所有人看到的标题一样，不会因为登录状态泄露内容。
 * 取不到（接口出错、超时、课时不公开）就返回空对象，用根布局的默认标题，页面照常打开。
 */
import type { ResponseData } from '@xmarching/api-types';
import type { Metadata } from 'next';

type LessonData = ResponseData<'/api/v1/lessons/{id}', 'get'>;
type CourseData = ResponseData<'/api/v1/courses/{slug}', 'get'>;

/** 和 next.config.ts 的转发用同一个后端地址 */
const API_ORIGIN = process.env.API_ORIGIN ?? 'http://localhost:3000';
/** 标题不能拖慢页面：后端 3 秒没回就用默认标题 */
const TIMEOUT_MS = 3000;

/** 摘要变成描述：合并空白，按字（不是按字节）取前 max 个，截断时加省略号 */
export function shortText(text: string | null | undefined, max = 80): string {
  const plain = (text ?? '').replace(/\s+/g, ' ').trim();
  const chars = Array.from(plain);
  return chars.length > max ? `${chars.slice(0, max).join('')}…` : plain;
}

async function getPublic<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${API_ORIGIN}${path}`, {
      cache: 'no-store',
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { data?: T } | null;
    return body?.data ?? null;
  } catch {
    return null;
  }
}

function meta(title: string, summary: string | null | undefined): Metadata {
  const description = shortText(summary);
  return description
    ? { title, description, openGraph: { title, description } }
    : { title, openGraph: { title } };
}

/** 课时页：`课时名 · 课程名`，描述取课时摘要 */
export async function lessonMetadata(id: string): Promise<Metadata> {
  const lesson = await getPublic<LessonData>(`/api/v1/lessons/${encodeURIComponent(id)}`);
  if (!lesson?.title) return {};
  const title = lesson.course?.title ? `${lesson.title} · ${lesson.course.title}` : lesson.title;
  return meta(title, lesson.summary);
}

/** 课程页：课程名，描述取课程摘要（没有摘要时用介绍） */
export async function courseMetadata(slug: string): Promise<Metadata> {
  const course = await getPublic<CourseData>(`/api/v1/courses/${encodeURIComponent(slug)}`);
  if (!course?.title) return {};
  return meta(course.title, course.summary || course.description);
}
