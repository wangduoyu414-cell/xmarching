import type { Metadata } from 'next';
import { ParticipationCardsView } from '@/components/me/ParticipationCardsView';

export const metadata: Metadata = { title: '参演卡' };

export default function ParticipationCardsPage() {
  return <ParticipationCardsView />;
}
