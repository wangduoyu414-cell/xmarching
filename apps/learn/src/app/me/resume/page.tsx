import type { Metadata } from 'next';
import { ResumeView } from '@/components/records/ResumeView';

export const metadata: Metadata = { title: '我的履历' };

export default function ResumePage() {
  return <ResumeView />;
}
