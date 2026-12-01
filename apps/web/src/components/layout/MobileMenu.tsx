'use client';

import { clsx } from 'clsx';
import { Menu, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Dialog } from 'radix-ui';
import { useState } from 'react';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { adminOrigin } from '@/lib/admin-origin';
import { useMe, useSession } from '@/lib/session';
import type { SiteLocale } from '@/lib/types';
import { DrillX } from '../brand/DrillX';
import { useCurrency } from '../CurrencyProvider';
import { isActive, type NavItem } from './NavLinks';
import { useChangeLocale, useSwitchableLocales } from './PreferenceMenus';

const chip = (active: boolean) =>
  clsx(
    'rounded border px-3 py-1.5 text-sm',
    active ? 'border-navy bg-navy text-white' : 'border-line text-ink hover:border-navy',
  );

/** 手机端：导航、语言、币种、登录都收进菜单（项目规划 §3.1） */
export function MobileMenu({ items, locales }: { items: NavItem[]; locales: SiteLocale[] }) {
  const t = useTranslations('nav');
  const pathname = usePathname();
  const locale = useLocale();
  const options = useSwitchableLocales(locales);
  const { change } = useChangeLocale();
  const { currency, currencies, setCurrency } = useCurrency();
  const [open, setOpen] = useState(false);
  const ta = useTranslations('account');
  const { me } = useMe();
  const { logout } = useSession();
  const router = useRouter();

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger
        className="header-menu rounded p-2 text-ink hover:text-navy"
        aria-label={t('menu')}
      >
        <Menu className="size-6" aria-hidden="true" />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <Dialog.Content className="fixed inset-y-0 right-0 z-50 flex w-[min(22rem,88vw)] flex-col overflow-y-auto bg-paper p-5 shadow-xl">
          <div className="mb-4 flex items-center justify-between">
            <Dialog.Title className="flex items-center gap-3 font-serif text-lg font-bold text-navy">
              <DrillX animated className="size-8" />
              {t('main')}
            </Dialog.Title>
            <Dialog.Close
              className="rounded p-2 text-muted hover:text-ink"
              aria-label={t('closeMenu')}
            >
              <X className="size-5" aria-hidden="true" />
            </Dialog.Close>
          </div>
          <Dialog.Description className="sr-only">{t('main')}</Dialog.Description>
          <nav aria-label={t('main')}>
            <ul className="divide-y divide-line border-y border-line">
              {items.map((item) => {
                const active = isActive(pathname, item.href);
                const directLearn = item.href === '/learning';
                const linkClass = clsx(
                  'flex items-baseline gap-4 py-3.5 text-base font-medium',
                  active ? 'text-accent' : 'text-ink',
                );
                return (
                  <li key={item.href}>
                    {directLearn ? (
                      // eslint-disable-next-line @next/next/no-html-link-for-pages -- 跨应用直达学堂
                      <a href="/learn" onClick={() => setOpen(false)} className={linkClass}>
                        {item.label}
                      </a>
                    ) : (
                      <Link
                        href={item.href}
                        onClick={() => setOpen(false)}
                        aria-current={active ? 'page' : undefined}
                        className={linkClass}
                      >
                        {item.label}
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          </nav>
          <section className="mt-6">
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">
              {t('language')}
            </h2>
            <div className="flex flex-wrap gap-2">
              {options.map((item) => (
                <button
                  key={item.code}
                  type="button"
                  lang={item.code}
                  className={chip(item.code === locale)}
                  onClick={() => {
                    setOpen(false);
                    change(item.code);
                  }}
                >
                  {item.nativeName}
                </button>
              ))}
            </div>
          </section>
          <section className="mt-6">
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">
              {t('currency')}
            </h2>
            <div className="flex flex-wrap gap-2">
              {currencies.map((item) => (
                <button
                  key={item.code}
                  type="button"
                  className={chip(item.code === currency)}
                  onClick={() => setCurrency(item.code)}
                >
                  {item.code}
                </button>
              ))}
            </div>
          </section>
          {me ? (
            <div className="mt-8 grid gap-3">
              <Link
                href="/me"
                onClick={() => setOpen(false)}
                className="rounded bg-navy px-4 py-3 text-center font-medium text-white hover:bg-navy-dark"
              >
                {ta('myAccount')} · {me.nickname}
              </Link>
              <a
                href={adminOrigin()}
                onClick={() => setOpen(false)}
                className="rounded border border-line px-4 py-2.5 text-center text-sm font-medium text-ink hover:border-navy"
              >
                {ta('adminConsole')}
              </a>
              <button
                type="button"
                onClick={async () => {
                  setOpen(false);
                  await logout();
                  router.push('/');
                }}
                className="rounded border border-line px-4 py-3 text-center font-medium text-ink hover:border-navy"
              >
                {ta('logout')}
              </button>
            </div>
          ) : (
            <div className="mt-8 grid gap-3">
              <Link
                href="/login"
                onClick={() => setOpen(false)}
                className="rounded bg-navy px-4 py-3 text-center font-medium text-white hover:bg-navy-dark"
              >
                {t('login')}
              </Link>
              <a
                href={adminOrigin()}
                onClick={() => setOpen(false)}
                className="rounded border border-line px-4 py-2.5 text-center text-sm font-medium text-muted hover:border-navy hover:text-navy"
              >
                {ta('adminConsole')}
              </a>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
