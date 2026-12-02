'use client';

import { Check, ChevronDown, Globe } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { DropdownMenu } from 'radix-ui';
import { useTransition } from 'react';
import { usePathname, useRouter } from '@/i18n/navigation';
import { routing, type AppLocale } from '@/i18n/routing';
import type { SiteLocale } from '@/lib/types';
import { useCurrency } from '../CurrencyProvider';

const itemClass =
  'flex cursor-pointer items-center justify-between gap-6 rounded px-3 py-2 text-sm text-ink outline-none data-[highlighted]:bg-surface data-[state=checked]:font-semibold data-[state=checked]:text-navy';
const contentClass = 'z-50 min-w-44 rounded-md border border-line bg-white p-1 shadow-card';

/** 只显示后台启用、并且已有界面文案的语言 */
export function useSwitchableLocales(locales: SiteLocale[]) {
  return locales.filter((item): item is SiteLocale & { code: AppLocale } =>
    (routing.locales as readonly string[]).includes(item.code),
  );
}

export function useChangeLocale() {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const change = (locale: AppLocale) =>
    startTransition(() => {
      const search = typeof window !== 'undefined' ? window.location.search : '';
      router.replace(search ? `${pathname}${search}` : pathname, { locale });
    });
  return { change, pending };
}

export function LocaleMenu({ locales }: { locales: SiteLocale[] }) {
  const t = useTranslations('nav');
  const current = useLocale();
  const options = useSwitchableLocales(locales);
  const { change } = useChangeLocale();
  const currentName = options.find((item) => item.code === current)?.nativeName ?? current;

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        className="flex items-center gap-1 rounded px-2 py-2 text-sm text-ink hover:text-navy"
        aria-label={`${t('language')}: ${currentName}`}
      >
        <Globe className="size-4" aria-hidden="true" />
        <span className="hidden xl:inline">{currentName}</span>
        <ChevronDown className="size-3.5 text-muted" aria-hidden="true" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={8} className={contentClass}>
          <DropdownMenu.RadioGroup
            value={current}
            onValueChange={(value) => change(value as AppLocale)}
          >
            {options.map((item) => (
              <DropdownMenu.RadioItem
                key={item.code}
                value={item.code}
                className={itemClass}
                lang={item.code}
              >
                {item.nativeName}
                <DropdownMenu.ItemIndicator>
                  <Check className="size-4 text-accent" aria-hidden="true" />
                </DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export function CurrencyMenu() {
  const t = useTranslations('nav');
  const { currency, currencies, setCurrency } = useCurrency();
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        className="flex items-center gap-1 rounded px-2 py-2 text-sm font-medium text-ink hover:text-navy"
        aria-label={`${t('currency')}: ${currency}`}
      >
        {currency}
        <ChevronDown className="size-3.5 text-muted" aria-hidden="true" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={8} className={contentClass}>
          <DropdownMenu.RadioGroup value={currency} onValueChange={setCurrency}>
            {currencies.map((item) => (
              <DropdownMenu.RadioItem key={item.code} value={item.code} className={itemClass}>
                <span>
                  <span className="inline-block w-10 font-medium">{item.code}</span>
                  <span className="text-muted">{item.symbol}</span>
                </span>
                <DropdownMenu.ItemIndicator>
                  <Check className="size-4 text-accent" aria-hidden="true" />
                </DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
