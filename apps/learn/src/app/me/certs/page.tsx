import type { Metadata } from 'next';
import { CertsView } from '@/components/records/CertsView';

export const metadata: Metadata = { title: '认证与学时' };

export default function CertsPage() {
  return <CertsView />;
}
