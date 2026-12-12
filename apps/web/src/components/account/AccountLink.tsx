import type { ReactNode } from 'react';
import { Link } from '@/i18n/navigation';

type Props = { href: string; className: string; children: ReactNode };

/** 个人中心内的链接保留官网语言，学堂链接交给浏览器整页打开独立应用。 */
export function AccountLink({ href, className, children }: Props) {
  return href.startsWith('/learn/') ? (
    <a className={className} href={href}>
      {children}
    </a>
  ) : (
    <Link className={className} href={href}>
      {children}
    </Link>
  );
}
