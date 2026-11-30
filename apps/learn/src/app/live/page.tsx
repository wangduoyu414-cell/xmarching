import type { Metadata } from 'next';
import { LiveListView } from '@/components/live/LiveListView';

export const metadata: Metadata = { title: '直播课表' };

export default function LivePage() {
  return <LiveListView />;
}
