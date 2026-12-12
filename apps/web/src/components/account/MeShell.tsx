'use client';

import { clsx } from 'clsx';
import {
  BadgeCheck,
  Bell,
  BellRing,
  ClipboardList,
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
  const { me, loading } = useMe({ required: true });
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !me)
      router.replace(
        `/login?from=${encodeURIComponent(pathname + window.location.search + window.location.hash)}`,
      );
  }, [loading, me, pathname, router]);

  if (!me)
    return (
      <div className="grid min-h-[50vh] place-items-center" aria-busy="true">
        <LoaderCircle className="size-8 animate-spin text-navy/40" aria-label={t('loading')} />
      </div>
    );

  // 注销冷静期内只能取消注销或退出（01 文档 §8.1）
  const restricted = me.status === 'DELETION_PENDING' && pathname !== '/me';

  return (
    <CurrentUser.Provider key={me.id} value={me}>
      <div className="container-content grid gap-8 py-8 md:py-12 lg:grid-cols-[13rem_minmax(0,1fr)]">
        <nav aria-label={t('title')} className="-mx-4 overflow-x-auto px-4 lg:mx-0 lg:px-0">
          <ul className="flex gap-1 lg:flex-col">
            {sections.map(({ href, key, icon: Icon }) => {
              const active =
                pathname === href || (href !== '/me' && pathname.startsWith(href + '/'));
              return (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={active ? 'page' : undefined}
                    className={clsx(
                      'flex items-center gap-2.5 whitespace-nowrap rounded px-3 py-2.5 text-sm transition-colors',
                      active ? 'bg-navy font-semibold text-white' : 'text-ink hover:bg-surface',
                    )}
                  >
                    <Icon className="size-4" aria-hidden="true" />
                    {t(key)}
                  </Link>
                </li>
              );
            })}
          </ul>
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
    <section className="rounded-lg border border-line bg-white">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
        <div>
          <h2 className="text-lg font-bold text-navy">{title}</h2>
          {description && <p className="mt-1 text-sm text-muted">{description}</p>}
        </div>
        {actions}
      </header>
      <div className="px-5 py-5 sm:px-6">{children}</div>
    </section>
  );
}
