import type { Metadata } from 'next';
import dynamic from 'next/dynamic';

export const metadata: Metadata = { title: '队形编辑器' };

const DrillEditor = dynamic(
  () => import('@/components/studio/drill/DrillEditor').then((m) => m.DrillEditor),
  { ssr: false },
);

export default function DrillPage() {
  return <DrillEditor />;
}
