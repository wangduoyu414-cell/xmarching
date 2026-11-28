'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { ApiError } from '@xmarching/api-types';
import { BadgeCheck } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { FormProvider, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { Link, useRouter } from '@/i18n/navigation';
import {
  ageOn,
  businessToday,
  isValidBirthDate,
  isValidEmail,
  isValidPhone,
  passwordProblem,
  returnTo,
} from '@/lib/account-rules';
import { api, call, type ConsentKey } from '@/lib/client';
import {
  clearRegisterTicket,
  parseRegisterTicket,
  readRegisterTicketRaw,
  subscribeRegisterTicket,
} from '@/lib/flash';
import { legalHref } from '@/lib/legal';
import { sendCode, useCountries, useSession, type PhoneValue } from '@/lib/session';
import { useSite } from '../providers/AppProviders';
import { Alert, Button, Field, inputClass, Segmented } from '../ui/form';
import { applyFieldError, useErrorText } from './errors';
import { CodeField, defaultCallingCode, PasswordField, PhoneFields, TextField } from './fields';

interface Values {
  realName: string;
  nickname: string;
  phone: PhoneValue;
  email: string;
  verifyChannel: 'SMS' | 'EMAIL';
  code: string;
  birthDate: string;
  occupation: string;
  country: string;
  region: string;
  password: string;
  confirm: string;
  agree: boolean;
  guardianName: string;
  guardianPhone: PhoneValue;
  guardianAgree: boolean;
}

/**
 * 注册（04 文档 §1.5）：真实姓名、手机号、邮箱、出生日期、职业、昵称、密码，
 * 手机号和邮箱至少验证一个；未满年龄门槛的需要监护人声明（§4）。
 */
export function RegisterForm({ from }: { from: string }) {
  const t = useTranslations('account');
  const tf = useTranslations('form');
  const locale = useLocale();
  const router = useRouter();
  const site = useSite();
  const countries = useCountries();
  const errorText = useErrorText();
  const { signedIn } = useSession();
  const [formError, setFormError] = useState<string | null>(null);
  const [today] = useState(() => businessToday());
  const { minorAgeThreshold, minorPolicy, passwordMinLength } = site.auth;

  // 验证码登录时未注册，带着 registerTicket 过来：已验证的联系方式不用再验证
  const ticketRaw = useSyncExternalStore(
    subscribeRegisterTicket,
    readRegisterTicketRaw,
    () => null,
  );
  const [now] = useState(() => Date.now());
  const ticket = useMemo(() => parseRegisterTicket(ticketRaw, now), [ticketRaw, now]);

  const schema = useMemo(
    () =>
      z
        .object({
          realName: z
            .string()
            .trim()
            .min(2, tf('length', { min: 2, max: 50 }))
            .max(50, tf('length', { min: 2, max: 50 })),
          nickname: z
            .string()
            .trim()
            .min(2, tf('length', { min: 2, max: 30 }))
            .max(30, tf('length', { min: 2, max: 30 })),
          phone: z.object({ countryCode: z.string(), number: z.string().trim() }),
          email: z.string().trim(),
          verifyChannel: z.enum(['SMS', 'EMAIL']),
          code: z.string().trim(),
          birthDate: z.string(),
          occupation: z
            .string()
            .trim()
            .min(1, tf('required'))
            .max(50, tf('length', { min: 1, max: 50 })),
          country: z.string(),
          region: z
            .string()
            .trim()
            .max(100, tf('length', { min: 0, max: 100 })),
          password: z.string(),
          confirm: z.string(),
          agree: z.boolean(),
          guardianName: z.string().trim(),
          guardianPhone: z.object({ countryCode: z.string(), number: z.string().trim() }),
          guardianAgree: z.boolean(),
        })
        .superRefine((v, ctx) => {
          const issue = (path: (string | number)[], message: string) =>
            ctx.addIssue({ code: 'custom', path, message });
          if (!isValidPhone(v.phone.countryCode, v.phone.number))
            issue(['phone', 'number'], tf('invalidPhone'));
          if (!isValidEmail(v.email)) issue(['email'], tf('invalidEmail'));
          if (!ticket && !/^\d{6}$/.test(v.code)) issue(['code'], tf('invalidCode'));
          if (!isValidBirthDate(v.birthDate, today)) issue(['birthDate'], tf('invalidBirthDate'));
          const problem = passwordProblem(v.password, passwordMinLength, [
            v.phone.number,
            `${v.phone.countryCode}${v.phone.number}`,
            v.email,
          ]);
          if (problem) issue(['password'], tf(`password.${problem}`, { min: passwordMinLength }));
          if (v.confirm !== v.password) issue(['confirm'], tf('passwordMismatch'));
          if (!v.agree) issue(['agree'], tf('mustAgree'));
          const age = ageOn(v.birthDate, today);
          if (age !== null && age < minorAgeThreshold && minorPolicy === 'GUARDIAN_DECLARATION') {
            if (v.guardianName.length < 2)
              issue(['guardianName'], tf('length', { min: 2, max: 50 }));
            if (!isValidPhone(v.guardianPhone.countryCode, v.guardianPhone.number))
              issue(['guardianPhone', 'number'], tf('invalidPhone'));
            if (!v.guardianAgree) issue(['guardianAgree'], tf('mustAgree'));
          }
        }),
    [tf, ticket, today, passwordMinLength, minorAgeThreshold, minorPolicy],
  );

  const callingCode = defaultCallingCode(locale);
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      realName: '',
      nickname: '',
      phone: { countryCode: callingCode, number: '' },
      email: '',
      verifyChannel: 'SMS',
      code: '',
      birthDate: '',
      occupation: '',
      country: '',
      region: '',
      password: '',
      confirm: '',
      agree: false,
      guardianName: '',
      guardianPhone: { countryCode: callingCode, number: '' },
      guardianAgree: false,
    },
  });

  // 带 ticket 进来时，把已验证的联系方式填好并锁定
  useEffect(() => {
    if (!ticket) return;
    form.setValue('verifyChannel', ticket.channel);
    if (ticket.phone) form.setValue('phone', ticket.phone);
    if (ticket.email) form.setValue('email', ticket.email);
  }, [ticket, form]);

  const [verifyChannel, birthDate] = useWatch({
    control: form.control,
    name: ['verifyChannel', 'birthDate'],
  });
  const age = ageOn(birthDate, today);
  const isMinor = age !== null && age < minorAgeThreshold;
  const blocked = isMinor && minorPolicy === 'BLOCK';
  const channel = ticket?.channel ?? verifyChannel;

  const send = async (): Promise<number | null> => {
    setFormError(null);
    if (!(await form.trigger(channel === 'SMS' ? 'phone.number' : 'email'))) return null;
    const values = form.getValues();
    try {
      return await sendCode(
        channel === 'SMS'
          ? { channel, scene: 'REGISTER', phone: values.phone }
          : { channel, scene: 'REGISTER', email: values.email.trim() },
      );
    } catch (error) {
      setFormError(errorText(error));
      return error instanceof ApiError ? (error.retryAfter ?? null) : null;
    }
  };

  const onSubmit = form.handleSubmit(async (v) => {
    setFormError(null);
    const guardian =
      isMinor && site.guardianConsent
        ? {
            name: v.guardianName.trim(),
            phone: v.guardianPhone,
            consentVersion: site.guardianConsent.version,
          }
        : undefined;
    try {
      const result = await call(() =>
        api.POST('/api/v1/auth/register', {
          body: {
            ...(ticket
              ? { registerTicket: ticket.ticket }
              : { verify: { channel: v.verifyChannel, code: v.code } }),
            realName: v.realName.trim(),
            nickname: v.nickname.trim(),
            phone: v.phone,
            email: v.email.trim(),
            birthDate: v.birthDate,
            occupation: v.occupation.trim(),
            country: v.country || undefined,
            region: v.region.trim() || undefined,
            password: v.password,
            consents: site.registrationConsents.map(({ key, version }) => ({
              key: key as ConsentKey,
              version,
            })),
            guardian,
          },
        }),
      );
      clearRegisterTicket();
      signedIn(result.user);
      returnTo(from, router.replace);
    } catch (error) {
      const message = errorText(error);
      // registerTicket 过期或已用过：清掉，让用户改用验证码
      if (ticket && error instanceof ApiError && error.code === 'VERIFY_CODE_INVALID') {
        clearRegisterTicket();
        setFormError(t('ticketExpired'));
        return;
      }
      const onField = applyFieldError(
        error,
        form.setError,
        message,
        {
          PHONE_TAKEN: 'phone.number',
          EMAIL_TAKEN: 'email',
          VERIFY_CODE_INVALID: 'code',
          MINOR_CONSENT_REQUIRED: 'guardianAgree',
        },
        {
          'guardian.name': 'guardianName',
          'guardian.phone.number': 'guardianPhone.number',
          'verify.code': 'code',
        },
      );
      if (!onField) setFormError(message);
    }
  });

  const consentLinks = site.registrationConsents.map((item, index) => (
    <span key={item.key}>
      {index > 0 && t('and')}
      <Link
        href={legalHref(item.key)}
        target="_blank"
        rel="noreferrer"
        className="font-medium text-navy underline underline-offset-2"
      >
        {t('docTitle', { title: item.title })}
      </Link>
    </span>
  ));
  const published = ['USER_AGREEMENT', 'PRIVACY_POLICY'].every((key) =>
    site.registrationConsents.some((page) => page.key === key),
  );
  if (!published) return <Alert tone="warning">{t('termsUnavailable')}</Alert>;
  const codeField = <CodeField onSend={send} hint={t('codeHint', { channel })} />;
  const agreeError = form.formState.errors.agree?.message;
  const guardianAgreeError = form.formState.errors.guardianAgree?.message;

  return (
    <FormProvider {...form}>
      <form onSubmit={onSubmit} noValidate className="space-y-8">
        <fieldset className="space-y-5">
          <legend className="mb-4 text-sm font-semibold uppercase tracking-wider text-muted">
            {t('stepContact')}
          </legend>
          {ticket ? (
            <Alert tone="success">
              <span className="inline-flex items-center gap-2">
                <BadgeCheck className="size-4" aria-hidden="true" />
                {t('verifiedContact', { target: ticket.targetMasked })}
              </span>
            </Alert>
          ) : (
            <Field label={t('verifyBy')}>
              <Segmented
                label={t('verifyBy')}
                value={verifyChannel}
                onChange={(value) => {
                  form.setValue('verifyChannel', value);
                  form.clearErrors('code');
                }}
                options={[
                  { value: 'SMS', label: t('byPhone') },
                  { value: 'EMAIL', label: t('byEmail') },
                ]}
              />
            </Field>
          )}
          <PhoneFields name="phone" label={t('phone')} disabled={ticket?.channel === 'SMS'} />
          {!ticket && channel === 'SMS' && codeField}
          <TextField
            name="email"
            type="email"
            autoComplete="email"
            label={t('email')}
            disabled={ticket?.channel === 'EMAIL'}
          />
          {!ticket && channel === 'EMAIL' && codeField}
          <p className="text-xs text-muted">{t('contactsHint')}</p>
        </fieldset>

        <fieldset className="grid gap-5 sm:grid-cols-2">
          <legend className="mb-4 text-sm font-semibold uppercase tracking-wider text-muted">
            {t('stepProfile')}
          </legend>
          <TextField
            name="realName"
            label={t('realName')}
            autoComplete="name"
            hint={t('realNameHint')}
          />
          <TextField name="nickname" label={t('nickname')} autoComplete="nickname" />
          <TextField
            name="birthDate"
            type="date"
            label={t('birthDate')}
            autoComplete="bday"
            max={today}
          />
          <TextField name="occupation" label={t('occupation')} autoComplete="organization-title" />
          <Field label={t('country')} optional htmlFor="register-country">
            <select id="register-country" {...form.register('country')} className={inputClass()}>
              <option value="">{t('countryPlaceholder')}</option>
              {countries.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.name}
                </option>
              ))}
            </select>
          </Field>
          <TextField name="region" label={t('region')} optional autoComplete="address-level1" />
        </fieldset>

        {isMinor && (
          <fieldset className="space-y-5 rounded-md border border-amber-300 bg-amber-50/60 p-5">
            <legend className="px-1 text-sm font-semibold text-amber-900">{t('minorTitle')}</legend>
            {blocked ? (
              <Alert tone="error">{t('minorBlocked', { age: minorAgeThreshold })}</Alert>
            ) : (
              <>
                <p className="text-sm text-amber-900">
                  {t('minorHint', { age: minorAgeThreshold })}
                </p>
                <TextField name="guardianName" label={t('guardianName')} />
                <PhoneFields name="guardianPhone" label={t('guardianPhone')} />
                <div>
                  <label className="flex items-start gap-2 text-sm">
                    <input
                      type="checkbox"
                      {...form.register('guardianAgree')}
                      className="mt-0.5 size-4 accent-navy"
                    />
                    <span>
                      {t('guardianAgree')}
                      {!site.guardianConsent && <span>{t('termsUnavailable')}</span>}
                      {site.guardianConsent && (
                        <Link
                          href={legalHref(site.guardianConsent.key)}
                          target="_blank"
                          rel="noreferrer"
                          className="font-medium text-navy underline underline-offset-2"
                        >
                          {t('docTitle', { title: site.guardianConsent.title })}
                        </Link>
                      )}
                    </span>
                  </label>
                  {guardianAgreeError && (
                    <p className="mt-1.5 text-sm text-accent">{guardianAgreeError}</p>
                  )}
                </div>
              </>
            )}
          </fieldset>
        )}

        <fieldset className="grid gap-5 sm:grid-cols-2">
          <legend className="mb-4 text-sm font-semibold uppercase tracking-wider text-muted">
            {t('stepPassword')}
          </legend>
          <PasswordField
            name="password"
            label={t('password')}
            autoComplete="new-password"
            hint={tf('passwordRule', { min: passwordMinLength })}
          />
          <PasswordField name="confirm" label={t('confirmPassword')} autoComplete="new-password" />
        </fieldset>

        <div>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              {...form.register('agree')}
              className="mt-0.5 size-4 accent-navy"
            />
            <span>
              {t('agree')}
              {consentLinks}
            </span>
          </label>
          {agreeError && <p className="mt-1.5 text-sm text-accent">{agreeError}</p>}
        </div>

        {formError && <Alert tone="error">{formError}</Alert>}
        <Button
          type="submit"
          loading={form.formState.isSubmitting}
          disabled={blocked || (isMinor && !site.guardianConsent)}
          className="w-full py-3 text-base"
        >
          {t('registerSubmit')}
        </Button>
        <p className="text-center text-sm text-muted">
          {t('hasAccount')}{' '}
          <Link
            href={'/login?from=' + encodeURIComponent(from)}
            className="font-semibold text-navy hover:underline"
          >
            {t('goLogin')}
          </Link>
        </p>
      </form>
    </FormProvider>
  );
}
