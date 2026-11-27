'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { ApiError } from '@xmarching/api-types';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { z } from 'zod';
import { Link, useRouter } from '@/i18n/navigation';
import { isValidEmail, isValidPhone, passwordProblem } from '@/lib/account-rules';
import { api, call } from '@/lib/client';
import { setFlash } from '@/lib/flash';
import { sendCode, type PhoneValue } from '@/lib/session';
import { useSite } from '../providers/AppProviders';
import { Alert, Button, Segmented } from '../ui/form';
import { applyFieldError, useErrorText } from './errors';
import { CodeField, defaultCallingCode, PasswordField, PhoneFields, TextField } from './fields';

type Channel = 'SMS' | 'EMAIL';
interface Values {
  phone: PhoneValue;
  email: string;
  code: string;
  newPassword: string;
  confirm: string;
}

/** 找回密码：只能用已验证的手机号或邮箱（04 文档 §2.1）；成功后所有设备需要重新登录 */
export function ForgotPasswordForm({ from }: { from: string }) {
  const t = useTranslations('account');
  const tf = useTranslations('form');
  const locale = useLocale();
  const router = useRouter();
  const errorText = useErrorText();
  const { passwordMinLength } = useSite().auth;
  const [channel, setChannel] = useState<Channel>('SMS');
  const [formError, setFormError] = useState<string | null>(null);
  const [sentHint, setSentHint] = useState(false);

  const schema = useMemo(
    () =>
      z
        .object({
          phone: z.object({ countryCode: z.string(), number: z.string().trim() }),
          email: z.string().trim(),
          code: z.string().trim(),
          newPassword: z.string(),
          confirm: z.string(),
        })
        .superRefine((v, ctx) => {
          const issue = (path: (string | number)[], message: string) =>
            ctx.addIssue({ code: 'custom', path, message });
          if (channel === 'SMS' && !isValidPhone(v.phone.countryCode, v.phone.number))
            issue(['phone', 'number'], tf('invalidPhone'));
          if (channel === 'EMAIL' && !isValidEmail(v.email)) issue(['email'], tf('invalidEmail'));
          if (!/^\d{6}$/.test(v.code)) issue(['code'], tf('invalidCode'));
          const problem = passwordProblem(v.newPassword, passwordMinLength, [
            channel === 'SMS' ? v.phone.number : v.email,
          ]);
          if (problem)
            issue(['newPassword'], tf(`password.${problem}`, { min: passwordMinLength }));
          if (v.confirm !== v.newPassword) issue(['confirm'], tf('passwordMismatch'));
        }),
    [channel, tf, passwordMinLength],
  );

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      phone: { countryCode: defaultCallingCode(locale), number: '' },
      email: '',
      code: '',
      newPassword: '',
      confirm: '',
    },
  });

  const send = async (): Promise<number | null> => {
    setFormError(null);
    if (!(await form.trigger(channel === 'SMS' ? 'phone.number' : 'email'))) return null;
    const values = form.getValues();
    try {
      const wait = await sendCode(
        channel === 'SMS'
          ? { channel, scene: 'RESET_PASSWORD', phone: values.phone }
          : { channel, scene: 'RESET_PASSWORD', email: values.email.trim() },
      );
      setSentHint(true);
      return wait;
    } catch (error) {
      setFormError(errorText(error));
      return error instanceof ApiError ? (error.retryAfter ?? null) : null;
    }
  };

  const onSubmit = form.handleSubmit(async (v) => {
    setFormError(null);
    try {
      await call(() =>
        api.POST('/api/v1/auth/password/reset', {
          body: {
            channel,
            ...(channel === 'SMS' ? { phone: v.phone } : { email: v.email.trim() }),
            code: v.code,
            newPassword: v.newPassword,
          },
        }),
      );
      setFlash('passwordReset');
      router.replace('/login?from=' + encodeURIComponent(from));
    } catch (error) {
      const message = errorText(error);
      if (!applyFieldError(error, form.setError, message, { VERIFY_CODE_INVALID: 'code' }))
        setFormError(message);
    }
  });

  return (
    <FormProvider {...form}>
      <form onSubmit={onSubmit} noValidate className="space-y-5">
        <Segmented
          label={t('verifyBy')}
          value={channel}
          onChange={(value) => {
            setChannel(value);
            setSentHint(false);
            form.clearErrors();
          }}
          options={[
            { value: 'SMS', label: t('byPhone') },
            { value: 'EMAIL', label: t('byEmail') },
          ]}
        />
        {channel === 'SMS' ? (
          <PhoneFields name="phone" label={t('phone')} />
        ) : (
          <TextField name="email" type="email" autoComplete="email" label={t('email')} />
        )}
        <CodeField onSend={send} hint={sentHint ? t('resetCodeSent') : undefined} />
        <PasswordField
          name="newPassword"
          label={t('newPassword')}
          autoComplete="new-password"
          hint={tf('passwordRule', { min: passwordMinLength })}
        />
        <PasswordField name="confirm" label={t('confirmPassword')} autoComplete="new-password" />
        {formError && <Alert tone="error">{formError}</Alert>}
        <Button
          type="submit"
          loading={form.formState.isSubmitting}
          className="w-full py-3 text-base"
        >
          {t('resetSubmit')}
        </Button>
        <p className="text-center text-sm text-muted">
          <Link
            href={'/login?from=' + encodeURIComponent(from)}
            className="font-semibold text-navy hover:underline"
          >
            {t('backToLogin')}
          </Link>
        </p>
      </form>
    </FormProvider>
  );
}
