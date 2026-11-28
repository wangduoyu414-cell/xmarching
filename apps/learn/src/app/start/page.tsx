import type { Metadata } from 'next';
import { Onboarding } from '@/components/start/Onboarding';

export const metadata: Metadata = { title: '第一次进入学堂' };

export default function StartPage() {
  return <Onboarding />;
}
