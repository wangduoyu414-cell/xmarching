import type { Metadata } from 'next';
import { RequestForm } from '@/components/matching/RequestForm';

export const metadata: Metadata = { title: '发需求' };

export default function NewRequestPage() {
  return <RequestForm />;
}
