import { MessageThread } from '@/components/account/MessageThread';
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <MessageThread id={(await params).id} />;
}
