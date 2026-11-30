import type { Metadata } from 'next';
import { AlumniView } from '@/components/me/AlumniView';

export const metadata: Metadata = { title: '毕业与校友' };

export default function AlumniPage() {
  return <AlumniView />;
}
