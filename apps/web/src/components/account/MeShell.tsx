'use client';

import { clsx } from 'clsx';
import {
  BadgeCheck,
  Bell,
  BellRing,
  ChevronDown,
  ClipboardList,
  Cloud,
  Heart,
  LayoutDashboard,
  LoaderCircle,
  MapPin,
  MessageSquare,
  Package,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { createContext, Suspense, useContext, useEffect, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import type { Me } from '@/lib/client';
import { useMe } from '@/lib/session';
import { QueryRetry } from './QueryRetry';
import { Alert } from '../ui/form';
import { useSite } from '../providers/AppProviders';
import { AccountLink } from './AccountLink';

const CurrentUser = createContext<Me | null>(null);

/** “我的”区域内的当前用户（一定已登录） */
export function useCurrentUser(): Me {
  const me = useContext(CurrentUser);
  if (!me) throw new Error('useCurrentUser must be used inside MeShell');
  return me;
}

export const ME_SECTIONS = [
  { href: '/me', key: 'overview', icon: LayoutDashboard },
  { href: '/me/profile', key: 'profile', icon: UserRound },
  { href: '/me/security', key: 'security', icon: ShieldCheck },
  { href: '/learn/me/drive', key: 'drive', icon: Cloud },
  { href: '/me/membership', key: 'membership', icon: BadgeCheck },
  { href: '/me/registrations', key: 'registrations', icon: ClipboardList },
  { href: '/me/notifications', key: 'notifications', icon: Bell },
  { href: '/me/addresses', key: 'addresses', icon: MapPin },
  { href: '/me/orders', key: 'orders', icon: Package },
  { href: '/me/favorites', key: 'favorites', icon: Heart },
  { href: '/me/following', key: 'following', icon: BellRing },
  { href: '/me/messages', key: 'messages', icon: MessageSquare },
] as const;

export function useMeSections() {
  const { features } = useSite();
  return ME_SECTIONS.filter(
    ({ key }) =>
      (key !== 'notifications' || features.notificationsInbox) &&
      (key !== 'messages' || features.messages) &&
      (key !== 'favorites' || features.favorites),
  );
}

function TaskReturn() {
  const sources = useSearchParams().getAll('from');
  const from = sources.length === 1 ? sources[0] : null;
  const t = useTranslations('tasks');
  const className =
    'mb-3 inline-flex min-h-11 items-center text-sm font-semibold text-navy underline underline-offset-4';
  if (from !== 'learn-me' && from !== 'web-me') return null;
  const academy = from === 'learn-me';
  return (
    <AccountLink className={className} href={academy ? '/learn/me#tasks' : '/me#tasks'}>
      {academy ? t('backLearn') : t('backWeb')}
    </AccountLink>
  );
}

/** 需要登录：未登录跳到登录页，登录后回到原页面 */
export function MeShell({ children }: { children: ReactNode }) {
  const t = useTranslations('me');
  const sections = useMeSections();
  const identity = useMe({ required: true });
  const { me, loading } = identity;
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !me && !identity.error)
      router.replace(
        `/login?from=${encodeURIComponent(pathname + window.location.search + window.location.hash)}`,
      );
  }, [loading, me, identity.error, pathname, router]);

  if (identity.error)
    return (
      <div className="container-content py-8">
        <QueryRetry query={identity} />
      </div>
    );
  if (!me)
    return (
      <div className="grid min-h-[50vh] place-items-center" aria-busy="true">
        <LoaderCircle className="size-8 animate-spin text-navy/40" aria-label={t('loading')} />
      </div>
    );

  // 注销冷静期内只能取消注销或退出（01 文档 §8.1）
  const restricted = me.status === 'DELETION_PENDING' && pathname !== '/me';

  const current = sections.find(
    ({ href }) => pathname === href || (href !== '/me' && pathname.startsWith(href + '/')),
  );
  const CurrentIcon = current?.icon ?? LayoutDashboard;
  const links = (
    <ul className="grid grid-cols-2 gap-1 max-[22rem]:grid-cols-1 sm:grid-cols-3 lg:grid-cols-1">
      {sections.map(({ href, key, icon: Icon }) => (
        <li key={href} className="min-w-0">
          {key === 'drive' ? (
            <a
              href={href}
              className="flex h-full min-h-11 items-center gap-2 rounded px-2 py-2 text-sm text-ink hover:bg-surface lg:gap-2.5 lg:px-3"
            >
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              {t(key)}
            </a>
          ) : (
            <Link
              href={href}
              aria-current={current?.href === href ? 'page' : undefined}
              onClick={(e) => e.currentTarget.closest('details')?.removeAttribute('open')}
              className={clsx(
                'flex h-full min-h-11 items-center gap-2 rounded px-2 py-2 text-sm [overflow-wrap:anywhere] transition-colors lg:gap-2.5 lg:px-3',
                current?.href === href
                  ? 'bg-navy font-semibold text-white'
                  : 'text-ink hover:bg-surface',
              )}
            >
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              {t(key)}
            </Link>
          )}
        </li>
      ))}
    </ul>
  );

  return (
    <CurrentUser.Provider key={me.id} value={me}>
      <div className="container-content grid grid-cols-1 gap-4 py-4 md:py-6 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-8 lg:py-10">
        <nav aria-label={t('title')} className="min-w-0">
          <details key={pathname} className="group rounded border border-line bg-card lg:hidden">
            <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2.5 px-3 py-2 text-sm text-navy [overflow-wrap:anywhere] [&::-webkit-details-marker]:hidden">
              <CurrentIcon className="size-5 shrink-0" aria-hidden="true" />
              <span className="text-muted">{t('title')}</span>
              {current && (
                <>
                  <span aria-hidden="true" className="text-brass">
                    /
                  </span>
                  <strong>{t(current.key)}</strong>
                </>
              )}
              <ChevronDown
                className="ml-auto size-4 shrink-0 group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>
            <div className="border-t border-line p-2">{links}</div>
          </details>
          <div className="hidden lg:block">{links}</div>
        </nav>
        <div className="min-w-0">
          {pathname !== '/me' && (
            <Suspense fallback={null}>
              <TaskReturn />
            </Suspense>
          )}
          {restricted ? <Alert tone="warning">{t('restrictedDuringDeletion')}</Alert> : children}
        </div>
      </div>
    </CurrentUser.Provider>
  );
}

/** 标题 + 卡片 */
export function MePanel({
  title,
  description,
  children,
  actions,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <section className="min-w-0 rounded-lg border border-line bg-card [overflow-wrap:anywhere]">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-4 sm:px-6">
        <div>
          <h2 className="text-lg font-bold text-navy">{title}</h2>
          {description && <p className="mt-1 text-sm text-muted">{description}</p>}
        </div>
        {actions}
      </header>
      <div className="px-4 py-5 sm:px-6">{children}</div>
    </section>
  );
}
