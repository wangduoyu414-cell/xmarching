'use client';
import { IntakeNotice, useIntake } from '../IntakeNotice';
import { OAuthButtons } from './OAuth';

import { zodResolver } from '@hookform/resolvers/zod';
import { ApiError } from '@xmarching/api-types';
import { clsx } from 'clsx';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { z } from 'zod';
import { Link, useRouter } from '@/i18n/navigation';
import { isValidEmail, isValidPhone, returnTo } from '@/lib/account-rules';
import { getCaptchaTicket } from '@/lib/captcha';
import { api, call } from '@/lib/client';
import { saveRegisterTicket, takeFlash, type FlashKey } from '@/lib/flash';
import { sendCode, useSession, type PhoneValue } from '@/lib/session';
import { Alert, Button, Segmented } from '../ui/form';
import { applyFieldError, useErrorText } from './errors';
import { CodeField, defaultCallingCode, PasswordField, PhoneFields, TextField } from './fields';

type Mode = 'code' | 'password';
type Channel = 'SMS' | 'EMAIL';
interface Values {
  phone: PhoneValue;
  email: string;
  code: string;
  password: string;
}
type LoginBody = Parameters<typeof login>[0];

async function login(body: {
  method: 'SMS_CODE' | 'EMAIL_CODE' | 'PASSWORD';
  phone?: PhoneValue;
  email?: string;
  code?: string;
  identifier?:
    | { type: 'PHONE'; phone: PhoneValue }
    | { type: 'EMAIL'; email: string }
    | { type: 'USERNAME'; username: string };
  password?: string;
}) {
  try {
    return await call(() => api.POST('/api/v1/auth/login', { body }));
  } catch (error) {
    // 同一账号连续输错 5 次后，密码登录需要人机验证（04 文档 §1.6）
    if (
      error instanceof ApiError &&
      error.code === 'CAPTCHA_REQUIRED' &&
      body.method === 'PASSWORD'
    ) {
      const captchaTicket = await getCaptchaTicket('passwordLogin');
      return call(() => api.POST('/api/v1/auth/login', { body: { ...body, captchaTicket } }));
    }
    throw error;
  }
}

/** 登录：验证码登录（手机号或邮箱）、密码登录；未注册的号码验证后进入注册（04 文档 §1.4） */
export function LoginForm({ from }: { from: string }) {
  const t = useTranslations('account');
  const availability = useTranslations('intake');
  const tf = useTranslations('form');
  const locale = useLocale();
  const router = useRouter();
  const errorText = useErrorText();
  const { signedIn } = useSession();
  const registration = useIntake({ kind: 'registration' });
  const oauth = useIntake({ kind: 'oauth' });
  const [mode, setMode] = useState<Mode>('password');
  const [channel, setChannel] = useState<Channel>('EMAIL');
  const [formError, setFormError] = useState<string | null>(null);
  const [flash, setFlashState] = useState<FlashKey | null>(null);

  // 从其他页面跳过来时的一次性提示（如“密码已重置”）；sessionStorage 只能在挂载后读
  useEffect(() => {
    // 读一次即删；开发模式下副作用会执行两次，第二次读到空值时不能把提示覆盖掉
    const value = takeFlash();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 浏览器存储只能在挂载后读
    if (value) setFlashState(value);
  }, []);

  const schema = useMemo(
    () =>
      z
        .object({
          phone: z.object({ countryCode: z.string(), number: z.string().trim() }),
          email: z.string().trim(),
          code: z.string().trim(),
          password: z.string(),
        })
        .superRefine((values, ctx) => {
          if (channel === 'SMS' && !isValidPhone(values.phone.countryCode, values.phone.number))
            ctx.addIssue({
              code: 'custom',
              path: ['phone', 'number'],
              message: tf('invalidPhone'),
            });
          if (channel === 'EMAIL') {
            if (mode === 'password') {
              const validAccount =
                isValidEmail(values.email) || /^[A-Za-z0-9_.-]{2,50}$/.test(values.email);
              if (!validAccount)
                ctx.addIssue({ code: 'custom', path: ['email'], message: t('invalidAccount') });
            } else if (!isValidEmail(values.email)) {
              ctx.addIssue({ code: 'custom', path: ['email'], message: tf('invalidEmail') });
            }
          }
          if (mode === 'code' && !/^\d{6}$/.test(values.code))
            ctx.addIssue({ code: 'custom', path: ['code'], message: tf('invalidCode') });
          if (mode === 'password' && !values.password)
            ctx.addIssue({ code: 'custom', path: ['password'], message: tf('required') });
        }),
    [channel, mode, t, tf],
  );

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      phone: { countryCode: defaultCallingCode(locale), number: '' },
      email: '',
      code: '',
      password: '',
    },
  });

  const switchTo = (next: { mode?: Mode; channel?: Channel }) => {
    if (next.mode) setMode(next.mode);
    if (next.channel) setChannel(next.channel);
    setFormError(null);
    form.clearErrors();
  };

  const send = async (): Promise<number | null> => {
    setFormError(null);
    if (!(await form.trigger(channel === 'SMS' ? 'phone.number' : 'email'))) return null;
    const values = form.getValues();
    try {
      return await sendCode(
        channel === 'SMS'
          ? { channel, scene: 'LOGIN', phone: values.phone }
          : { channel, scene: 'LOGIN', email: values.email.trim() },
      );
    } catch (error) {
      setFormError(errorText(error));
      return error instanceof ApiError ? (error.retryAfter ?? null) : null;
    }
  };

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null);
    const email = values.email.trim();
    const body: LoginBody =
      mode === 'code'
        ? channel === 'SMS'
          ? { method: 'SMS_CODE', phone: values.phone, code: values.code }
          : { method: 'EMAIL_CODE', email, code: values.code }
        : {
            method: 'PASSWORD',
            identifier:
              channel === 'SMS'
                ? { type: 'PHONE', phone: values.phone }
                : email.includes('@')
                  ? { type: 'EMAIL', email }
                  : { type: 'USERNAME', username: email },
            password: values.password,
          };
    try {
      const result = await login(body);
      if ('needRegister' in result) {
        if (registration.block) {
          setFormError(availability(registration.block));
          return;
        }
        saveRegisterTicket({
          ticket: result.registerTicket,
          channel: result.channel,
          targetMasked: result.targetMasked,
          expiresIn: result.expiresIn,
          ...(result.channel === 'SMS' ? { phone: values.phone } : { email }),
        });
        router.push('/register?from=' + encodeURIComponent(from));
        return;
      }
      signedIn(result.user);
      returnTo(from, router.replace);
    } catch (error) {
      const message = errorText(error);
      if (!applyFieldError(error, form.setError, message, { VERIFY_CODE_INVALID: 'code' }))
        setFormError(message);
    }
  });

  const tabs: { value: Mode; label: string }[] = [
    { value: 'password', label: t('passwordLogin') },
    { value: 'code', label: t('codeLogin') },
  ];

  return (
    <FormProvider {...form}>
      <IntakeNotice state={registration} />
      {oauth.block === 'oauth' && <IntakeNotice state={oauth} />}
      {!oauth.block && <OAuthButtons from={from} />}
      <form method="post" onSubmit={onSubmit} noValidate aria-busy={!form.formState.isReady}>
        <fieldset disabled={!form.formState.isReady} className="min-w-0 space-y-5">
          {flash && <Alert tone="success">{t(`flash.${flash}`)}</Alert>}
          <div
            role="tablist"
            aria-label={t('loginMethod')}
            className="grid grid-cols-2 border-b border-line"
          >
            {tabs.map((tab) => (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={mode === tab.value}
                onClick={() => switchTo({ mode: tab.value })}
                className={clsx(
                  '-mb-px min-h-11 border-b-2 pb-2 text-[15px] font-semibold transition-colors',
                  mode === tab.value
                    ? 'border-accent text-navy'
                    : 'border-transparent text-muted hover:text-ink',
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <Segmented
            label={t('loginBy')}
            value={channel}
            onChange={(value) => switchTo({ channel: value })}
            options={
              mode === 'password'
                ? [
                    { value: 'EMAIL', label: t('byAccount') },
                    { value: 'SMS', label: t('byPhone') },
                  ]
                : [
                    { value: 'SMS', label: t('byPhone') },
                    { value: 'EMAIL', label: t('byEmail') },
                  ]
            }
          />
          {channel === 'SMS' ? (
            <PhoneFields name="phone" label={t('phone')} />
          ) : mode === 'password' ? (
            <TextField
              name="email"
              type="text"
              autoComplete="username"
              label={t('accountLabel')}
              placeholder={t('accountPlaceholder')}
            />
          ) : (
            <TextField name="email" type="email" autoComplete="email" label={t('email')} />
          )}
          {mode === 'code' ? (
            <CodeField onSend={send} hint={t('codeLoginHint')} />
          ) : (
            <PasswordField
              name="password"
              label={t('password')}
              extra={
                <Link
                  href={'/forgot-password?from=' + encodeURIComponent(from)}
                  className="text-xs text-navy hover:underline"
                >
                  {t('forgotPassword')}
                </Link>
              }
            />
          )}
          {formError && <Alert tone="error">{formError}</Alert>}
          <Button
            type="submit"
            loading={form.formState.isSubmitting}
            className="w-full py-3 text-base"
          >
            {t('loginSubmit')}
          </Button>
          {!registration.block && (
            <p className="text-center text-sm text-muted">
              {t('noAccount')}{' '}
              <Link
                href={'/register?from=' + encodeURIComponent(from)}
                className="font-semibold text-navy hover:underline"
              >
                {t('goRegister')}
              </Link>
            </p>
          )}
        </fieldset>
      </form>
    </FormProvider>
  );
}
