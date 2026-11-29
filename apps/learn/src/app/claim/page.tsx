import type { Metadata } from 'next';
import { type ClaimTarget, ClaimView } from '@/components/records/ClaimView';

export const metadata: Metadata = { title: '认领' };

const TYPES = ['TEAM', 'PERSON', 'ORG'] as const;

/** 官网“这是我的……”链到这里：/learn/claim?type=TEAM&id=…&name=… */
export default async function ClaimPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; id?: string; name?: string }>;
}) {
  const { type, id, name } = await searchParams;
  const kind = TYPES.find((t) => t === type);
  const target: ClaimTarget | null =
    kind && id ? { type: kind, id, ...(name ? { name: name.slice(0, 80) } : {}) } : null;
  return <ClaimView target={target} />;
}
