import Image from 'next/image';
export type EmptyIllustration = 'search' | 'orders' | 'favorites' | 'registrations' | 'messages';
type Illustration = EmptyIllustration | 'lost' | 'paused' | 'success';

/**
 * 系统插画：日场素材（public/art/empty）有的用新图；订单、收藏还没有新图，先用 11 月的插画。
 */
const SOURCES: Record<Illustration, string> = {
  search: '/art/empty/no-results.webp',
  registrations: '/art/empty/no-registration.webp',
  messages: '/art/empty/no-messages.webp',
  lost: '/art/empty/not-found.webp',
  paused: '/art/empty/maintenance.webp',
  success: '/art/empty/success.webp',
  orders: '/brand/system/orders.webp',
  favorites: '/brand/system/favorites.webp',
};

export function SystemIllustration({
  name,
  className = 'size-28',
}: {
  name: Illustration;
  className?: string;
}) {
  return (
    <Image
      alt=""
      aria-hidden="true"
      src={SOURCES[name]}
      width={256}
      height={256}
      unoptimized
      className={className}
    />
  );
}
