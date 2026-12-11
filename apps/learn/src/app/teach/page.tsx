import type { Metadata } from 'next';
import { TeachHome } from '@/components/teach/TeachHome';

export const metadata: Metadata = { title: '工作台' };

/**
 * ?team=ID 或 ?camp=ID：直接选中对应的乐团或学习营；
 * ?tab=live：打开“直播”标签，&live=ID 标出刚保存的场次（排直播、改直播后跳回这里）。
 */
export default async function TeachPage({
  searchParams,
}: {
  searchParams: Promise<{ team?: string; camp?: string; tab?: string; live?: string }>;
}) {
  const { team, camp, tab, live } = await searchParams;
  return (
    <TeachHome
      initial={team ? `TEAM:${team}` : camp ? `CAMP:${camp}` : undefined}
      initialTab={tab}
      highlight={live}
    />
  );
}
