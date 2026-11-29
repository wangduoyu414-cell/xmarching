import type { Metadata } from 'next';
import { MessagesHome } from '@/components/messages/MessagesHome';

export const metadata: Metadata = { title: '消息' };

export default async function MessagesPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  return <MessagesHome tab={tab === 'notices' ? 'notices' : 'chat'} />;
}
