import type { Metadata } from 'next';
import { StudioView } from '@/components/market/StudioView';

export const metadata: Metadata = { title: '创作中心' };

export default function StudioPage() {
  return <StudioView />;
}
