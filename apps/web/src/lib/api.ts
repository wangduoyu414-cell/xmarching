import { mockCustomerServices, mockHome, mockSite } from './mock';
import type { CSItem, HomeView, SiteView } from './types';

/** 服务端渲染时直接请求后端 */
const API_ORIGIN = process.env.API_ORIGIN ?? 'http://localhost:3000';

/** 已接通真实后端的接口；其余用示例数据（.env.example 有说明） */
const LIVE = new Set(
  (process.env.API_LIVE ?? 'site')
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean),
);

/**
 * 前台 GET 接口：带 lang 参数，结果按标签缓存。
 * 后台改了内容，后端调用 /api/revalidate 让对应标签失效（协作文档 §5.12）。
 */
async function apiGet<T>(
  path: string,
  locale: string,
  tags: string[],
  revalidate: number,
): Promise<T> {
  const url = new URL(`/api/v1${path}`, API_ORIGIN);
  url.searchParams.set('lang', locale);
  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
    next: { revalidate, tags },
  });
  if (!response.ok) throw new Error(`GET ${url.pathname} → ${response.status}`);
  return ((await response.json()) as { data: T }).data;
}

export async function getSite(locale: string): Promise<SiteView> {
  const fallback = mockSite(locale);
  if (!LIVE.has('site')) return fallback;
  try {
    // P0 的 /site 只有语言、币种、功能开关等字段，其余先用示例数据补齐（frontend-requests.md FR-2）
    const live = await apiGet<Partial<SiteView>>('/site', locale, ['site'], 600);
    return { ...fallback, ...live };
  } catch (error) {
    console.warn(
      '[api] /site 暂不可用，使用示例数据：',
      error instanceof Error ? error.message : error,
    );
    return fallback;
  }
}

export async function getHome(locale: string): Promise<HomeView> {
  if (!LIVE.has('home')) return mockHome(locale);
  return apiGet<HomeView>('/home', locale, ['home'], 60);
}

/** 客服名单（03 文档 §2.1 /customer-services，规则见 04 文档 §14） */
export async function getCustomerServices(locale: string, scene = 'GENERAL'): Promise<CSItem[]> {
  if (!LIVE.has('customer-services')) return mockCustomerServices(locale);
  return apiGet<CSItem[]>(`/customer-services?scene=${scene}`, locale, ['customer-services'], 600);
}
