import type { Metadata } from 'next';
import { CampsView } from '@/components/camps/CampsView';

export const metadata: Metadata = { title: '学习营' };

export default function CampsPage() {
  return <CampsView />;
}
