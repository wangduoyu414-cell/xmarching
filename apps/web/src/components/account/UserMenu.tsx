'use client';

import { clsx } from 'clsx';
import {
  ChevronDown,
  GraduationCap,
  LogOut,
  Settings,
  ShieldCheck,
  User,
  UserRound,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { DropdownMenu } from 'radix-ui';
import { Link, useRouter } from '@/i18n/navigation';
import { adminOrigin, canSeeAdminEntry } from '@/lib/admin-origin';
import type { Me } from '@/lib/client';
import { useMe, useSession } from '@/lib/session';

export function Avatar({
  me,
  size = 'sm',
}: {
  me: Pick<Me, 'nickname' | 'avatar'>;
  size?: 'sm' | 'lg';
}) {
  const box = size === 'lg' ? 'size-16 text-2xl' : 'size-8 text-sm';
  if (me.avatar)
    // eslint-disable-next-line @next/next/no-img-element -- 头像来自 CDN
    return <img src={me.avatar.url} alt="" className={clsx(box, 'rounded-full object-cover')} />;
  return (
    <span
      className={clsx(box, 'grid place-items-center rounded-full bg-navy font-semibold text-white')}
      aria-hidden="true"
    >
      {Array.from(me.nickname)[0]?.toUpperCase() ?? <UserRound className="size-4" />}
    </span>
  );
}

const itemClass =
  'flex cursor-pointer items-center gap-2.5 rounded px-3 py-2 text-sm text-ink outline-none data-[highlighted]:bg-surface';

/** 页头右侧：未登录显示“登录”，登录后显示头像菜单 */
export function UserMenu() {
  const t = useTranslations('account');
  const { me } = useMe();
  const { logout } = useSession();
  const router = useRouter();

  if (!me)
    return (
      <Link
        href="/login"
        className="ml-2 whitespace-nowrap rounded border border-navy px-3.5 py-1.5 text-sm font-medium text-navy transition-colors hover:bg-navy hover:text-white"
      >
        {t('login')}
      </Link>
    );

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        className="ml-2 flex items-center gap-2 rounded py-1 pl-1 pr-2 text-sm text-ink hover:bg-surface"
        aria-label={t('accountMenu')}
      >
        <Avatar me={me} />
        <span className="hidden max-w-28 truncate xl:inline">{me.nickname}</span>
        <ChevronDown className="size-3.5 text-muted" aria-hidden="true" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={8}
          className="z-50 min-w-48 rounded-md border border-line bg-white p-1 shadow-card"
        >
          <DropdownMenu.Label className="truncate px-3 py-2 text-xs text-muted">
            {me.nickname}
          </DropdownMenu.Label>
          <DropdownMenu.Item asChild className={itemClass}>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- 跨应用整页进入学堂 */}
            <a href="/learn">
              <GraduationCap className="size-4 text-muted" aria-hidden="true" />
              {t('enterAcademy')}
            </a>
          </DropdownMenu.Item>
          <DropdownMenu.Item className={itemClass} onSelect={() => router.push('/me')}>
            <User className="size-4 text-muted" aria-hidden="true" />
            {t('myAccount')}
          </DropdownMenu.Item>
          <DropdownMenu.Item className={itemClass} onSelect={() => router.push('/me/security')}>
            <ShieldCheck className="size-4 text-muted" aria-hidden="true" />
            {t('security')}
          </DropdownMenu.Item>
          {canSeeAdminEntry(me) && (
            <DropdownMenu.Item
              className={itemClass}
              onSelect={() => {
                window.location.href = adminOrigin();
              }}
            >
              <Settings className="size-4 text-muted" aria-hidden="true" />
              {t('adminConsole')}
            </DropdownMenu.Item>
          )}
          <DropdownMenu.Separator className="my-1 h-px bg-line" />
          <DropdownMenu.Item
            className={itemClass}
            onSelect={async () => {
              await logout();
              router.push('/');
            }}
          >
            <LogOut className="size-4 text-muted" aria-hidden="true" />
            {t('logout')}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
