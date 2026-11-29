import type { Metadata } from 'next';
import { EntitlementsView } from '@/components/me/EntitlementsView';

export const metadata: Metadata = { title: '开通与兑换码' };

export default function EntitlementsPage() {
  return <EntitlementsView />;
}
