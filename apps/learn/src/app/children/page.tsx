import type { Metadata } from 'next';
import { ChildrenView } from '@/components/children/ChildrenView';

export const metadata: Metadata = { title: '孩子' };

export default function ChildrenPage() {
  return <ChildrenView />;
}
