'use client';
import { useSite } from '../providers/AppProviders';
import { WebsiteImage } from '@/components/ui/WebsiteImage';
import { clsx } from 'clsx';

/**
 * 联盟字标：素材库“首页/xmarching蓝色”裁掉透明边后导出（public/brand/logo.png）。
 * 深色底上反白。字标不重画，拿到矢量原件后再替换。
 */
export function Logo({
  position = 'nav',
  tone = 'navy',
  className,
}: {
  position?: 'nav' | 'footer' | 'account' | 'accountMobile' | 'membership';
  tone?: 'navy' | 'light';
  className?: string;
}) {
  const { logo } = useSite();
  return (
    <WebsiteImage
      siteImage={logo ?? undefined}
      slotKey={position + '.logo'}
      src="/brand/logo.png"
      alt=""
      loading={position === 'nav' ? 'eager' : 'lazy'}
      width={105}
      height={36}
      className={clsx('block h-8 w-auto', tone === 'light' && 'brightness-0 invert', className)}
    />
  );
}
