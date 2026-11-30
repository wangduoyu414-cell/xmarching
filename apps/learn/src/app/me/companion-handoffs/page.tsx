import type { Metadata } from 'next';
import { AppBar } from '@/components/AppBar';
import { CompanionHandoffsPanel } from '@/components/teach/CompanionHandoffsPanel';

export const metadata: Metadata = { title: '伴学转交' };

export default function CompanionHandoffsPage() {
  return (
    <main className="pb-10">
      <AppBar title="伴学转交" back="/teach" />
      <CompanionHandoffsPanel />
    </main>
  );
}
