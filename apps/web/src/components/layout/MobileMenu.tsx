'use client';

import { clsx } from 'clsx';
import { Check, ChevronDown, Globe2, Menu, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Dialog } from 'radix-ui';
import { useState, useSyncExternalStore } from 'react';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { useMe, useSession } from '@/lib/session';
import type { SiteLocale } from '@/lib/types';
import { SiteLoginLink } from '../account/SiteLoginLink';
import { DrillX } from '../brand/DrillX';
import { useCurrency } from '../CurrencyProvider';
import { isActive, type NavItem } from './NavLinks';
import { useChangeLocale, useSwitchableLocales } from './PreferenceMenus';

const subscribe = () => () => {};

const chip = (active: boolean) =>
  clsx(
    'inline-flex min-h-11 items-center gap-1.5 rounded border px-3 py-1.5 text-sm',
    active ? 'border-navy bg-navy text-white' : 'border-line text-ink hover:border-navy',
  );

/** 手机端：导航、语言、登录和已启用的币种选择都收进菜单（项目规划 §3.1） */
export function MobileMenu({ items, locales }: { items: NavItem[]; locales: SiteLocale[] }) {
  const t = useTranslations('nav');
  const pathname = usePathname();
  const locale = useLocale();
  const options = useSwitchableLocales(locales);
  const { change } = useChangeLocale();
  const { enabled, currency, currencies, setCurrency } = useCurrency();
  const [open, setOpen] = useState(false);
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const ta = useTranslations('account');
  const { me } = useMe();
  const { logout } = useSession();
  const router = useRouter();

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger
        disabled={!ready}
        aria-busy={!ready}
        className="header-menu min-h-11 min-w-11 rounded p-2 text-ink hover:text-navy disabled:cursor-wait disabled:opacity-50"
        aria-label={t('menu')}
      >
        <Menu className="size-6" aria-hidden="true" />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <Dialog.Content className="fixed inset-y-0 right-0 z-50 flex w-[min(22rem,90vw)] flex-col overflow-y-auto overscroll-contain bg-paper scroll-pt-16 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-xl landscape:sm:w-[min(34rem,85vw)]">
          <div className="sticky top-0 z-10 flex shrink-0 items-center justify-between bg-paper py-2">
            <Dialog.Title className="flex items-center gap-3 font-serif text-lg font-bold text-navy">
              <DrillX animated className="size-8" />
              {t('main')}
            </Dialog.Title>
            <Dialog.Close
              className="grid size-11 shrink-0 place-items-center rounded text-muted hover:text-ink"
              aria-label={t('closeMenu')}
            >
              <X className="size-5" aria-hidden="true" />
            </Dialog.Close>
          </div>
          <Dialog.Description className="sr-only">{t('main')}</Dialog.Description>
          <nav aria-label={t('main')}>
            <ul className="grid border-t border-line landscape:sm:grid-cols-2 landscape:sm:gap-x-5">
              {items.map((item) => {
                const active = isActive(pathname, item.href);
                const Open = item.href === '/learn' ? 'a' : Link;
                const linkClass = clsx(
                  'flex min-h-11 items-center border-b border-line py-2.5 text-base [overflow-wrap:anywhere]',
                  active ? 'bg-navy/5 font-bold text-navy' : 'font-medium text-ink hover:text-navy',
                );
                return (
                  <li key={item.href}>
                    <Open
                      href={item.href}
                      onClick={() => setOpen(false)}
                      aria-current={active ? 'page' : undefined}
                      className={linkClass}
                    >
                      {active && (
                        <span aria-hidden className="me-2 h-5 w-1 shrink-0 rounded-r-sm bg-brass" />
                      )}
                      {item.label}
                    </Open>
                  </li>
                );
              })}
            </ul>
          </nav>
          {me ? (
            <div className="mt-4 grid gap-2 [overflow-wrap:anywhere]">
              <Link
                href="/me"
                onClick={() => setOpen(false)}
                className="rounded bg-navy px-4 py-3 text-center font-medium text-white hover:bg-navy-dark"
              >
                {ta('myAccount')} · {me.nickname}
              </Link>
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
            <div className="mt-4 grid gap-2 [overflow-wrap:anywhere]">
              <SiteLoginLink
                onClick={() => setOpen(false)}
                className="rounded bg-navy px-4 py-3 text-center font-medium text-white hover:bg-navy-dark"
              >
                {t('login')}
              </SiteLoginLink>
            </div>
          )}
          <details className="group mt-4 border-y border-line open:pb-3">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm text-muted [&::-webkit-details-marker]:hidden">
              <Globe2 className="size-4 shrink-0" aria-hidden="true" />
              {t('language')}
              <span className="ml-auto font-medium text-navy">
                {options.find((item) => item.code === locale)?.nativeName ?? locale}
              </span>
              <ChevronDown
                className="size-4 group-open:rotate-180 motion-safe:transition-transform motion-safe:duration-150"
                aria-hidden="true"
              />
            </summary>
            <div className="flex flex-wrap gap-2">
              {options.map((item) => (
                <button
                  key={item.code}
                  type="button"
                  lang={item.code}
                  className={chip(item.code === locale)}
                  aria-pressed={item.code === locale}
                  onClick={() => {
                    setOpen(false);
                    change(item.code);
                  }}
                >
                  {item.code === locale && <Check className="size-4" aria-hidden />}
                  {item.nativeName}
                </button>
              ))}
            </div>
          </details>
          {enabled && (
            <details className="group border-b border-line open:pb-3">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm text-muted [&::-webkit-details-marker]:hidden">
                {t('currency')}
                <span className="ml-auto font-medium text-navy">{currency}</span>
                <ChevronDown
                  className="size-4 group-open:rotate-180 motion-safe:transition-transform motion-safe:duration-150"
                  aria-hidden="true"
                />
              </summary>
              <div className="flex flex-wrap gap-2">
                {currencies.map((item) => (
                  <button
                    key={item.code}
                    type="button"
                    className={chip(item.code === currency)}
                    aria-pressed={item.code === currency}
                    onClick={() => setCurrency(item.code)}
                  >
                    {item.code === currency && <Check className="size-4" aria-hidden />}
                    {item.code}
                  </button>
                ))}
              </div>
            </details>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
