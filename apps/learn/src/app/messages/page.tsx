import type { Metadata } from 'next';
import { Notifications } from '@/components/messages/Notifications';

export const metadata: Metadata = { title: '消息' };

export default function MessagesPage() {
  return <Notifications />;
}
