import { clsx } from 'clsx';

/**
 * 输入框样式（服务端、客户端组件都能用，所以不放在带 'use client' 的 form.tsx 里）。
 * width：宽度类名。不能在外面再叠一个宽度类，两个宽度类谁生效取决于样式表顺序。
 */
export function inputClass(invalid?: boolean, width = 'w-full'): string {
  return clsx(
    'block min-h-11 max-w-full scroll-mt-28 rounded border bg-white px-3 py-2.5 text-base sm:text-[15px] text-ink placeholder:text-muted/70',
    width,
    'transition-colors focus:outline-none focus:ring-2 focus:ring-navy/15',
    'disabled:cursor-not-allowed disabled:bg-surface disabled:text-muted',
    invalid ? 'border-accent focus:border-accent' : 'border-line focus:border-navy',
  );
}
