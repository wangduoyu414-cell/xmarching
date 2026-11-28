import type { Metadata } from 'next';
import { CheckInView } from '@/components/checkin/CheckInView';

export const metadata: Metadata = { title: '打卡与印章册' };

export default function CheckInPage() {
  return <CheckInView />;
}
