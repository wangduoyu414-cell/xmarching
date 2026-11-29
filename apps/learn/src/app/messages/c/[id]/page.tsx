import type { Metadata } from 'next';
import { ChannelThread } from '@/components/messages/ChatThread';

export const metadata: Metadata = { title: '频道' };

export default async function ChannelPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ChannelThread id={id} />;
}
