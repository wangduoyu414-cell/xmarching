import type { Metadata } from 'next';
import { HomeworkNew } from '@/components/teach/HomeworkNew';

export const metadata: Metadata = { title: '布置作业' };

export default async function HomeworkNewPage({
  searchParams,
}: {
  searchParams: Promise<{ team?: string; camp?: string }>;
}) {
  const { team, camp } = await searchParams;
  return <HomeworkNew teamId={team} campId={camp} />;
}
