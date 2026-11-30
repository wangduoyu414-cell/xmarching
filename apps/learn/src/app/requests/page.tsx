import type { Metadata } from 'next';
import { RequestsView } from '@/components/matching/RequestsView';

export const metadata: Metadata = { title: '需求单' };

export default function RequestsPage() {
  return <RequestsView />;
}
