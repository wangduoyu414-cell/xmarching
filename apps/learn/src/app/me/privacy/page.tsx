import type { Metadata } from 'next';
import { PrivacyView } from '@/components/me/PrivacyView';

export const metadata: Metadata = { title: '隐私设置' };

export default function PrivacyPage() {
  return <PrivacyView />;
}
