import type { Metadata } from 'next';
import { LiveScheduleEdit } from '@/components/teach/LiveScheduleForm';

export const metadata: Metadata = { title: '修改直播' };

export default async function LiveEditPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <LiveScheduleEdit id={decodeURIComponent(id)} />;
}
