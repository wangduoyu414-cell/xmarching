import { notFound, redirect } from 'next/navigation';
import { legacyDestination } from '@/components/messages/links';

export default async function LegacyNotificationPage({
  params,
}: {
  params: Promise<{ legacy: string[] }>;
}) {
  const destination = legacyDestination((await params).legacy);
  if (!destination) notFound();
  redirect(destination);
}
