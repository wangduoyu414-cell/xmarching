import type { Metadata } from 'next';
import { AppBar } from '@/components/AppBar';
import { CompanionHandoffsPanel } from '@/components/teach/CompanionHandoffsPanel';

export const metadata: Metadata = { title: '请老师答疑' };

export default function CompanionHandoffsPage() {
  return (
    <main className="pb-10">
      <AppBar title="请老师答疑" back="/me" />
      <CompanionHandoffsPanel view="me" />
    </main>
  );
}
