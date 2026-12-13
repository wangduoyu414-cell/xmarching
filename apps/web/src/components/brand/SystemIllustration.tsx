import { WebsiteImage } from '@/components/ui/WebsiteImage';
export type EmptyIllustration = 'search' | 'orders' | 'favorites' | 'registrations' | 'messages';
type Illustration = EmptyIllustration | 'lost' | 'paused' | 'success';

/**
 * 系统插画：全部统一为日场素材（public/art/empty/*.webp）。
 */
const SOURCES: Record<Illustration, string> = {
  search: '/editions/2a84f70/art/empty/no-results.webp',
  registrations: '/art/empty/no-registration.webp',
  messages: '/art/empty/no-messages.webp',
  lost: '/art/empty/not-found.webp',
  paused: '/art/empty/maintenance.webp',
  success: '/editions/2a84f70/art/empty/success.webp',
  orders: '/art/empty/no-orders.webp',
  favorites: '/art/empty/no-favorites.webp',
};

export function SystemIllustration({
  name,
  className = 'size-28',
}: {
  name: Illustration;
  className?: string;
}) {
  return (
    <WebsiteImage
      slotKey={'status.' + name}
      optimized
      alt=""
      aria-hidden="true"
      src={SOURCES[name]}
      width={256}
      height={256}
      className={className}
    />
  );
}
