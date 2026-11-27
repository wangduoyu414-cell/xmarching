import Image from 'next/image';
export type EmptyIllustration = 'search' | 'orders' | 'favorites' | 'registrations' | 'messages';
type Illustration = EmptyIllustration | 'lost' | 'paused' | 'success';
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
      src={'/brand/system/' + name + '.webp'}
      width={256}
      height={256}
      unoptimized
      className={className}
    />
  );
}
