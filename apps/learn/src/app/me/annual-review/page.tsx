import type { Metadata } from 'next';
import { AnnualReview } from '@/components/me/AnnualReview';
import { defaultYear } from '@/lib/annual';

export const metadata: Metadata = { title: '年度回顾' };

// 默认年份按当天算
export const dynamic = 'force-dynamic';

export default async function AnnualReviewPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string }>;
}) {
  const { year } = await searchParams;
  const y = Number(year);
  return <AnnualReview year={Number.isInteger(y) && y >= 2000 && y <= 2100 ? y : defaultYear()} />;
}
