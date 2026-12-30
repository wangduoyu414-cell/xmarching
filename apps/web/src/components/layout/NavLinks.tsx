'use client';

import { clsx } from 'clsx';
import { Link, usePathname } from '@/i18n/navigation';

export interface NavItem {
  href: string;
  label: string;
}

export function isActive(pathname: string, href: string): boolean {
  if (href === '/review' && /^\/(works|teams)(\/|$)/.test(pathname)) return true;
  if (href === '/season' && /^\/(events|seasons|review|works)(\/|$)/.test(pathname)) return true;
  if (href === '/learn' && /^\/(learning|education)(\/|$)/.test(pathname)) return true;
  if (href === '/community' && /^\/(gear|teams|orgs|people|shows)(\/|$)/.test(pathname))
    return true;
  return href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);
}

/** 顶部导航：当前栏目下方插一面红色三角旗，其他栏目移入时旗子半透明摆动；“学堂”跨应用整页打开 */
export function NavLinks({ items, label }: { items: NavItem[]; label: string }) {
  const pathname = usePathname();
  return (
    <nav aria-label={label} className="header-nav h-full">
      <ul className="flex h-full items-center gap-0.5 xl:gap-1.5">
        {items.map((item) => {
          const active = isActive(pathname, item.href);
          const Open = item.href === '/learn' ? 'a' : Link;
          const className = clsx(
            'group relative flex h-full items-center whitespace-nowrap px-2 text-[15px] transition-colors xl:px-3',
            active ? 'font-semibold text-navy' : 'font-medium text-ink hover:text-navy',
          );
          const flag = (
            <span
              aria-hidden="true"
              className={clsx(
                'absolute bottom-0.5 left-1/2 -ml-[9px] h-[9px] w-[18px] origin-left bg-accent [clip-path:polygon(0_0,100%_50%,0_100%)] transition-opacity',
                active
                  ? 'opacity-100'
                  : 'opacity-0 motion-safe:group-hover:animate-[pennant-wave_0.45s_ease-in-out_1] group-hover:opacity-50 group-focus-visible:opacity-50',
              )}
            />
          );
          return (
            <li key={item.href} className="h-full">
              <Open
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={className}
              >
                {item.label}
                {flag}
              </Open>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
