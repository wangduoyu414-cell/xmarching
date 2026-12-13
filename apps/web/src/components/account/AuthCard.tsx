import { clsx } from 'clsx';
import type { ReactNode } from 'react';
import { DrillX } from '../brand/DrillX';
import { Logo } from '../ui/Logo';

/** 登录、注册、找回密码页的卡片布局 */
export function AuthCard({
  title,
  subtitle,
  wide = false,
  formation = false,
  children,
}: {
  title: string;
  subtitle?: string;
  wide?: boolean;
  formation?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="bg-surface px-4 py-10 md:py-16">
      <div
        className={clsx(
          'mx-auto overflow-hidden rounded-card bg-card shadow-card',
          formation
            ? 'grid max-w-4xl lg:grid-cols-[minmax(13rem,2fr)_minmax(0,3fr)]'
            : wide
              ? 'max-w-2xl'
              : 'max-w-md',
        )}
      >
        {formation && (
          <div
            aria-hidden="true"
            className="hidden flex-col justify-between bg-navy p-8 text-teng lg:flex"
          >
            <Logo position="account" tone="light" className="h-9 self-start" />
            <DrillX animated className="my-auto aspect-square w-full max-w-64 self-center" />
          </div>
        )}
        <div className="min-w-0 px-5 py-8 sm:px-10 sm:py-10">
          <div className="mb-8 text-center">
            <div
              className={clsx('flex items-center justify-center gap-3', formation && 'lg:hidden')}
            >
              {formation && <DrillX animated className="size-10 text-navy" />}
              <Logo position="accountMobile" />
            </div>
            <h1 className="mt-4 text-2xl font-bold text-navy">{title}</h1>
            {subtitle && <p className="mt-2 text-sm text-muted">{subtitle}</p>}
          </div>
          {children}
        </div>
      </div>
    </section>
  );
}
