import type { Metadata } from 'next';
import { ConversationThread } from '@/components/messages/ChatThread';

export const metadata: Metadata = { title: '私聊' };

export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ConversationThread id={id} />;
}
