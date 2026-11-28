import type { Metadata } from 'next';
import { BindChild } from '@/components/children/BindChild';

export const metadata: Metadata = { title: '绑定孩子' };

export default async function BindChildPage({
  searchParams,
}: {
  searchParams: Promise<{ child?: string; code?: string }>;
}) {
  const { child = '', code = '' } = await searchParams;
  return <BindChild childUserId={child} code={code} />;
}
