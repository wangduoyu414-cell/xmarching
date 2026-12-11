'use client';

import dynamic from 'next/dynamic';
import { Skeleton } from '@/components/States';

// ssr:false 只能在客户端组件里用；page.tsx 保持服务端组件并保留 metadata
const DrillEditorInner = dynamic(
  () => import('./DrillEditor').then((m) => m.DrillEditor),
  { ssr: false, loading: () => <Skeleton rows={3} /> },
);

export function DrillEditorLoader() {
  return <DrillEditorInner />;
}
