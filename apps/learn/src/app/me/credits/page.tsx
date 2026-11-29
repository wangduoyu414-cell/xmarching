import type { Metadata } from 'next';
import { CreditsView } from '@/components/records/CreditsView';

export const metadata: Metadata = { title: '署名确认' };

export default function CreditsPage() {
  return <CreditsView />;
}
