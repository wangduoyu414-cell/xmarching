import type { Metadata } from 'next';
import { DealView } from '@/components/matching/DealView';

export const metadata: Metadata = { title: '成交' };

/** 服务方从机构中心进来带 `?as=provider` */
export default async function DealPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ as?: string }>;
}) {
  const [{ id }, { as }] = await Promise.all([params, searchParams]);
  return <DealView id={id} asProvider={as === 'provider'} />;
}
