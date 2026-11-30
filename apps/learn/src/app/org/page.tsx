import type { Metadata } from 'next';
import { OrgHome } from '@/components/org/OrgHome';

export const metadata: Metadata = { title: '我的机构' };

export default function OrgPage() {
  return <OrgHome />;
}
