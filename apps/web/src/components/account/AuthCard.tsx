import { clsx } from 'clsx';
import type { ReactNode } from 'react';
import { Logo } from '../ui/Logo';

/** 登录、注册、找回密码页的卡片布局 */
export function AuthCard({
  title,
  subtitle,
  wide = false,
  children,
}: {
  title: string;
  subtitle?: string;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="bg-surface px-4 py-10 md:py-16">
      <div
        className={clsx(
          'mx-auto rounded-lg bg-white px-5 py-8 shadow-card sm:px-10 sm:py-10',
          wide ? 'max-w-2xl' : 'max-w-md',
        )}
      >
        <div className="mb-8 text-center">
          <Logo className="justify-center" />
          <h1 className="mt-6 text-2xl font-bold text-navy">{title}</h1>
          {subtitle && <p className="mt-2 text-sm text-muted">{subtitle}</p>}
        </div>
        {children}
      </div>
    </section>
  );
}
