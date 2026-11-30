import type { Metadata } from 'next';
import { LiveRoomView } from '@/components/live/LiveRoomView';

export const metadata: Metadata = { title: '直播间' };

export default async function LiveDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <LiveRoomView id={id} />;
}
