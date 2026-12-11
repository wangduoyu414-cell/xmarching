import type { Metadata } from 'next';
import { DrillEditorLoader } from '@/components/studio/drill/DrillEditorLoader';

export const metadata: Metadata = { title: '队形编辑器' };

export default function DrillPage() {
  return <DrillEditorLoader />;
}
