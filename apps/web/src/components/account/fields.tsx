'use client';

import { clsx } from 'clsx';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { get, useFormContext, type FieldErrors } from 'react-hook-form';
import { useCountries } from '@/lib/session';
import { Field, inputClass, PasswordInput } from '../ui/form';

/** 各语言默认的电话区号 */
const DEFAULT_REGION: Record<string, [region: string, callingCode: string]> = {
  'zh-CN': ['CN', '+86'],
  'zh-TW': ['TW', '+886'],
  en: ['US', '+1'],
  ja: ['JP', '+81'],
  ko: ['KR', '+82'],
  es: ['ES', '+34'],
  fr: ['FR', '+33'],
  de: ['DE', '+49'],
};

export function defaultCallingCode(locale: string): string {
  return (DEFAULT_REGION[locale] ?? DEFAULT_REGION['zh-CN']!)[1];
}

/** 取嵌套字段的错误文案，如 phone.number */
function fieldError(errors: FieldErrors, name: string): string | undefined {
  return (get(errors, name) as { message?: string } | undefined)?.message;
}

/** 区号 + 手机号。表单里存 { countryCode, number }，与接口 PhoneInput 一致 */
export function PhoneFields({
  name,
  label,
  disabled,
  hint,
}: {
  name: string;
  label: ReactNode;
  disabled?: boolean;
  hint?: ReactNode;
}) {
  const t = useTranslations('account');
  const locale = useLocale();
  const countries = useCountries();
  const id = useId();
  const {
    register,
    setValue,
    watch,
    formState: { errors, isSubmitted },
  } = useFormContext();
  const countryCode: string = watch(`${name}.countryCode`) ?? '';
  const [region, setRegion] = useState(
    () => (DEFAULT_REGION[locale] ?? DEFAULT_REGION['zh-CN']!)[0],
  );
  // 多个国家共用区号（如 +1），选中项优先用用户选的国家，否则取第一个匹配区号的国家
  const selected =
    countries.find((item) => item.code === region && item.callingCode === countryCode) ??
    countries.find((item) => item.callingCode === countryCode);
  const error: string | undefined =
    fieldError(errors, `${name}.number`) ?? fieldError(errors, `${name}.countryCode`);

  return (
    <Field label={label} htmlFor={id} error={error} hint={hint}>
      <div className="flex gap-2">
        <select
          aria-label={t('callingCode')}
          value={selected?.code ?? ''}
          disabled={disabled || countries.length === 0}
          onChange={(event) => {
            const country = countries.find((item) => item.code === event.target.value);
            if (!country) return;
            setRegion(country.code);
            setValue(`${name}.countryCode`, country.callingCode, {
              shouldValidate: isSubmitted,
              shouldDirty: true,
            });
          }}
          className={clsx(inputClass(false, 'w-[40%] max-w-36'), 'shrink-0 truncate pr-2')}
        >
          {countries.length === 0 && <option value="">{countryCode}</option>}
          {countries.map((item) => (
            <option key={item.code} value={item.code}>
              {item.callingCode} {item.name}
            </option>
          ))}
        </select>
        <input
          id={id}
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          disabled={disabled}
          aria-invalid={Boolean(error)}
          aria-describedby={hint || error ? id + '-help' : undefined}
          {...register(`${name}.number`)}
          className={clsx(inputClass(Boolean(error)), 'min-w-0')}
        />
      </div>
    </Field>
  );
}

/** 获取验证码按钮：发送成功后倒计时；onSend 返回需要等待的秒数，失败返回 null */
export function SendCodeButton({
  onSend,
  disabled,
}: {
  onSend: () => Promise<number | null>;
  disabled?: boolean;
}) {
  const t = useTranslations('account');
  const [left, setLeft] = useState(0);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (left <= 0) return;
    const timer = setTimeout(() => setLeft((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [left]);

  return (
    <button
      type="button"
      disabled={disabled || sending || left > 0}
      onClick={async () => {
        setSending(true);
        try {
          const wait = await onSend();
          if (wait) setLeft(wait);
        } finally {
          setSending(false);
        }
      }}
      className="min-h-11 max-w-full shrink-0 rounded border border-navy px-3 text-sm font-medium text-navy transition-colors hover:bg-navy hover:text-white disabled:cursor-not-allowed disabled:border-line disabled:text-muted disabled:hover:bg-transparent"
    >
      {left > 0 ? t('resendIn', { seconds: left }) : t('sendCode')}
    </button>
  );
}

/** 6 位验证码 + 获取按钮 */
export function CodeField({
  name = 'code',
  label,
  onSend,
  sendDisabled,
  hint,
}: {
  name?: string;
  label?: ReactNode;
  onSend: () => Promise<number | null>;
  sendDisabled?: boolean;
  hint?: ReactNode;
}) {
  const t = useTranslations('account');
  const id = useId();
  const {
    register,
    formState: { errors },
  } = useFormContext();
  const error: string | undefined = fieldError(errors, name);
  return (
    <Field label={label ?? t('code')} htmlFor={id} error={error} hint={hint}>
      <div className="flex flex-wrap gap-2">
        <input
          id={id}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          aria-invalid={Boolean(error)}
          aria-describedby={hint || error ? id + '-help' : undefined}
          {...register(name)}
          className={clsx(inputClass(Boolean(error)), 'min-w-0 flex-[1_0_7.5rem] tracking-[0.3em]')}
        />
        <SendCodeButton onSend={onSend} disabled={sendDisabled} />
      </div>
    </Field>
  );
}

/** 普通文本输入（自动取字段错误） */
export function TextField({
  name,
  label,
  type = 'text',
  autoComplete,
  placeholder,
  optional,
  hint,
  disabled,
  max,
}: {
  name: string;
  label: ReactNode;
  type?: string;
  autoComplete?: string;
  placeholder?: string;
  optional?: boolean;
  hint?: ReactNode;
  disabled?: boolean;
  max?: string;
}) {
  const id = useId();
  const {
    register,
    formState: { errors },
  } = useFormContext();
  const error: string | undefined = fieldError(errors, name);
  return (
    <Field label={label} htmlFor={id} error={error} hint={hint} optional={optional}>
      <input
        id={id}
        type={type}
        autoComplete={autoComplete}
        placeholder={placeholder}
        disabled={disabled}
        max={max}
        aria-invalid={Boolean(error)}
        aria-describedby={hint || error ? id + '-help' : undefined}
        {...register(name)}
        className={inputClass(Boolean(error))}
      />
    </Field>
  );
}

/** 密码输入（可显示明文） */
export function PasswordField({
  name,
  label,
  autoComplete = 'current-password',
  hint,
  extra,
}: {
  name: string;
  label: ReactNode;
  autoComplete?: string;
  hint?: ReactNode;
  /** 标签右侧的附加内容，如“忘记密码？” */
  extra?: ReactNode;
}) {
  const id = useId();
  const {
    register,
    formState: { errors },
  } = useFormContext();
  const error: string | undefined = fieldError(errors, name);
  return (
    <Field label={label} htmlFor={id} error={error} hint={hint} aside={extra}>
      <PasswordInput
        id={id}
        autoComplete={autoComplete}
        invalid={Boolean(error)}
        aria-describedby={hint || error ? id + '-help' : undefined}
        {...register(name)}
      />
    </Field>
  );
}

/**
 * 国家/地区下拉（名称取后端，协作文档 §5.4）。选项异步加载，加载完再挂到表单上：
 * 否则默认值（如 CN）在空列表里对不上，界面显示“请选择”，提交的却是默认值。
 */
export function CountrySelect({
  name,
  id,
  invalid,
}: {
  name: string;
  id: string;
  invalid?: boolean;
}) {
  const t = useTranslations('account');
  const countries = useCountries();
  const { register } = useFormContext();
  if (countries.length === 0)
    return (
      <select id={id} disabled className={inputClass()}>
        <option>{t('countryPlaceholder')}</option>
      </select>
    );
  return (
    <select id={id} {...register(name)} className={inputClass(invalid)}>
      <option value="">{t('countryPlaceholder')}</option>
      {countries.map((item) => (
        <option key={item.code} value={item.code}>
          {item.name}
        </option>
      ))}
    </select>
  );
}
