import type { Metadata } from 'next';
import { SearchView } from '@/components/search/SearchView';
import { SEARCH_TYPES } from '@/lib/search';

export const metadata: Metadata = { title: '搜索' };

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; type?: string }>;
}) {
  const sp = await searchParams;
  const q = (sp.q ?? '').trim().slice(0, 100);
  const type = SEARCH_TYPES.find((t) => t === sp.type);
  // key：换了搜索词时输入框跟着换
  return <SearchView key={q} q={q} type={type} />;
}
