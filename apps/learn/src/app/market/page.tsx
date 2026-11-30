import type { Metadata } from 'next';
import { MarketView } from '@/components/market/MarketView';

export const metadata: Metadata = { title: '作品市场' };

export default function MarketPage() {
  return <MarketView />;
}
