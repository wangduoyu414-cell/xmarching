import type { Metadata } from 'next';
import { ModerationView } from '@/components/me/ModerationView';

export const metadata: Metadata = { title: '审核与申诉' };

export default function ModerationPage() {
  return <ModerationView />;
}
