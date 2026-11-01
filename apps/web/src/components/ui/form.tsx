'use client';

import { clsx } from 'clsx';
import { Eye, EyeOff, LoaderCircle } from 'lucide-react';
import { useTranslations } from 'next-intl';
import {
  useId,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react';

/** width：宽度类名。不能在外面再叠一个宽度类，两个宽度类谁生效取决于样式表顺序 */
export function inputClass(invalid?: boolean, width = 'w-full'): string {
  return clsx(
    'block rounded border bg-white px-3 py-2.5 text-[15px] text-ink placeholder:text-muted/70',
    width,
    'transition-colors focus:outline-none focus:ring-2 focus:ring-navy/15',
    'disabled:cursor-not-allowed disabled:bg-surface disabled:text-muted',
    invalid ? 'border-accent focus:border-accent' : 'border-line focus:border-navy',
  );
}

/** 表单项：标签、控件、说明、错误提示 */
export function Field({
  label,
  htmlFor,
  error,
  hint,
  optional,
  aside,
  children,
  className,
}: {
  label: ReactNode;
  htmlFor?: string;
  error?: string;
  hint?: ReactNode;
  optional?: boolean;
  /** 标签行右侧的内容，如“忘记密码？”链接；放在 label 外面，不算进输入框的名称 */
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const t = useTranslations('form');
  return (
    <div className={className}>
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <label htmlFor={htmlFor} className="flex items-baseline gap-2 text-sm font-medium text-ink">
          {label}
          {optional && <span className="text-xs font-normal text-muted">{t('optional')}</span>}
        </label>
        {aside}
      </div>
      {children}
      {error ? (
        <p role="alert" className="mt-1.5 text-sm text-accent">
          {error}
        </p>
      ) : (
        hint && <p className="mt-1.5 text-xs text-muted">{hint}</p>
      )}
    </div>
  );
}

const BUTTON_VARIANTS = {
  primary: 'bg-navy text-white hover:bg-navy-dark disabled:bg-navy/50',
  accent: 'bg-accent text-white hover:bg-accent-dark disabled:bg-accent/50',
  outline: 'border border-navy text-navy hover:bg-navy hover:text-white disabled:opacity-50',
  ghost: 'text-navy hover:bg-surface disabled:opacity-50',
  danger: 'border border-accent text-accent hover:bg-accent hover:text-white disabled:opacity-50',
} as const;

export function Button({
  variant = 'primary',
  loading = false,
  className,
  children,
  disabled,
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof BUTTON_VARIANTS;
  loading?: boolean;
}) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={clsx(
        'inline-flex items-center justify-center gap-2 rounded px-4 py-2.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed',
        BUTTON_VARIANTS[variant],
        className,
      )}
      {...props}
    >
      {loading && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
}

const ALERT_TONES = {
  info: 'border-navy/20 bg-navy/5 text-navy',
  success: 'border-emerald-600/25 bg-emerald-50 text-emerald-800',
  warning: 'border-amber-500/30 bg-amber-50 text-amber-900',
  error: 'border-accent/30 bg-accent/5 text-accent-dark',
} as const;

export function Alert({
  tone = 'info',
  children,
  className,
}: {
  tone?: keyof typeof ALERT_TONES;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={clsx(
        'rounded border px-4 py-3 text-sm leading-relaxed',
        ALERT_TONES[tone],
        className,
      )}
    >
      {children}
    </div>
  );
}

/** 密码输入框，可切换显示明文 */
export function PasswordInput({
  invalid,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  const t = useTranslations('form');
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <input
        {...props}
        type={visible ? 'text' : 'password'}
        className={clsx(inputClass(invalid), 'pr-11')}
      />
      <button
        type="button"
        onClick={() => setVisible((value) => !value)}
        className="absolute inset-y-0 right-0 grid w-11 place-items-center text-muted hover:text-ink"
        aria-label={visible ? t('hidePassword') : t('showPassword')}
      >
        {visible ? (
          <EyeOff className="size-4" aria-hidden="true" />
        ) : (
          <Eye className="size-4" aria-hidden="true" />
        )}
      </button>
    </div>
  );
}

/** 分段切换（手机号 / 邮箱等） */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  label: string;
}) {
  const id = useId();
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="inline-flex rounded border border-line bg-surface p-1"
    >
      {options.map((option) => (
        <button
          key={option.value}
          id={`${id}-${option.value}`}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          onClick={() => onChange(option.value)}
          className={clsx(
            'rounded px-3 py-1.5 text-sm transition-colors',
            value === option.value
              ? 'bg-white font-semibold text-navy shadow-sm'
              : 'text-muted hover:text-ink',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
