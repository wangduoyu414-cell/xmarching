'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { ApiError } from '@xmarching/api-types';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { z } from 'zod';
import { Link, useRouter } from '@/i18n/navigation';
import { isValidEmail, isValidPhone, passwordProblem, validUsername } from '@/lib/account-rules';
import { api, call } from '@/lib/client';
import { setFlash } from '@/lib/flash';
import { sendCode, type PhoneValue } from '@/lib/session';
import { useSite } from '../providers/AppProviders';
import { Alert, Button, Segmented } from '../ui/form';
import { applyFieldError, useErrorText } from './errors';
import { CodeField, defaultCallingCode, PasswordField, PhoneFields, TextField } from './fields';

type Channel = 'SMS' | 'EMAIL' | 'GUARDIAN';
interface Values {
  username: string;
  phone: PhoneValue;
  email: string;
  code: string;
  newPassword: string;
  confirm: string;
}

/** 家长协助找回时用学生登录名和对应家长手机，独立于家长自己的账号。 */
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
          username: z.string().trim(),
          phone: z.object({ countryCode: z.string(), number: z.string().trim() }),
          email: z.string().trim(),
          code: z.string().trim(),
          newPassword: z.string(),
          confirm: z.string(),
        })
        .superRefine((v, ctx) => {
          const issue = (path: (string | number)[], message: string) =>
            ctx.addIssue({ code: 'custom', path, message });
          if (channel === 'GUARDIAN' && !validUsername(v.username))
            issue(['username'], t('usernameRule'));
          if (channel !== 'EMAIL' && !isValidPhone(v.phone.countryCode, v.phone.number))
            issue(['phone', 'number'], tf('invalidPhone'));
          if (channel === 'EMAIL' && !isValidEmail(v.email)) issue(['email'], tf('invalidEmail'));
          if (!/^\d{6}$/.test(v.code)) issue(['code'], tf('invalidCode'));
          const problem = passwordProblem(v.newPassword, passwordMinLength, [
            channel !== 'EMAIL' ? v.phone.number : v.email,
          ]);
          if (problem)
            issue(['newPassword'], tf(`password.${problem}`, { min: passwordMinLength }));
          if (v.confirm !== v.newPassword) issue(['confirm'], tf('passwordMismatch'));
        }),
    [channel, tf, t, passwordMinLength],
  );

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      username: '',
      phone: { countryCode: defaultCallingCode(locale), number: '' },
      email: '',
      code: '',
      newPassword: '',
      confirm: '',
    },
  });

  const send = async (): Promise<number | null> => {
    setFormError(null);
    if (
      !(await form.trigger(
        channel === 'GUARDIAN'
          ? ['username', 'phone.number']
          : channel === 'SMS'
            ? 'phone.number'
            : 'email',
      ))
    )
      return null;
    const values = form.getValues();
    try {
      const wait = await sendCode(
        channel === 'GUARDIAN'
          ? {
              channel: 'SMS',
              scene: 'GUARDIAN_RESET',
              username: values.username.trim(),
              phone: values.phone,
            }
          : channel === 'SMS'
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
            channel: channel === 'GUARDIAN' ? 'SMS' : channel,
            username: channel === 'GUARDIAN' ? v.username : undefined,
            ...(channel !== 'EMAIL' ? { phone: v.phone } : { email: v.email.trim() }),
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
            form.setValue('code', '');
            form.clearErrors();
          }}
          options={[
            { value: 'SMS', label: t('byPhone') },
            { value: 'EMAIL', label: t('byEmail') },
            { value: 'GUARDIAN', label: t('guardianPhone') },
          ]}
        />
        {channel === 'GUARDIAN' && (
          <TextField
            name="username"
            label={t('username')}
            autoComplete="username"
            hint={t('usernameRule')}
          />
        )}
        {channel !== 'EMAIL' ? (
          <PhoneFields
            name="phone"
            label={channel === 'GUARDIAN' ? t('guardianPhone') : t('phone')}
          />
        ) : (
          <TextField name="email" type="email" autoComplete="email" label={t('email')} />
        )}
        <CodeField key={channel} onSend={send} hint={sentHint ? t('resetCodeSent') : undefined} />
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
