import type { Metadata } from 'next';
import { ClinicSubmitView } from '@/components/clinics/ClinicSubmitView';

export const metadata: Metadata = { title: '看片会' };

export default async function ClinicPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ClinicSubmitView id={id} />;
}
