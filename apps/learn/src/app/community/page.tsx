import type { Metadata } from 'next';
import { CommunityHome } from '@/components/community/CommunityHome';

export const metadata: Metadata = { title: '社区' };

export default function CommunityPage() {
  return <CommunityHome />;
}
