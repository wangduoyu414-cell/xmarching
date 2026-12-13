'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { FormProvider, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { Link } from '@/i18n/navigation';
import {
  ageOn,
  businessToday,
  isValidBirthDate,
  isValidPhone,
  maskEmail,
  maskPhone,
} from '@/lib/account-rules';
import { api, call } from '@/lib/client';
import { legalHref } from '@/lib/legal';
import { ME_KEY, type PhoneValue } from '@/lib/session';
import { useSite } from '../providers/AppProviders';
import { Alert, Button, Field, inputClass } from '../ui/form';
import { AvatarPanel } from './AvatarPanel';
import { applyFieldError, useErrorText } from './errors';
import { CountrySelect, defaultCallingCode, PhoneFields, TextField } from './fields';
import { VerifiedBadge } from './MeOverview';
import { MePanel, useCurrentUser } from './MeShell';

interface Values {
  nickname: string;
  realName: string;
  birthDate: string;
  occupation: string;
  country: string;
  region: string;
  locale: string;
  currency: string;
  guardianName: string;
  guardianPhone: PhoneValue;
  guardianAgree: boolean;
}

/** 个人资料（03 文档 PATCH /me）。手机号、邮箱在“账号安全”里改 */
export function ProfileForm() {
  const t = useTranslations('me');
  const ta = useTranslations('account');
  const tf = useTranslations('form');
  const locale = useLocale();
  const site = useSite();
  const me = useCurrentUser();
  const queryClient = useQueryClient();
  const errorText = useErrorText();
  const [today] = useState(() => businessToday());
  const [result, setResult] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const { minorAgeThreshold, minorPolicy } = site.auth;

  const schema = useMemo(
    () =>
      z
        .object({
          nickname: z
            .string()
            .trim()
            .min(2, tf('length', { min: 2, max: 30 }))
            .max(30, tf('length', { min: 2, max: 30 })),
          realName: z
            .string()
            .trim()
            .min(me.username && !me.realName ? 0 : 2, tf('length', { min: 2, max: 50 }))
            .max(50, tf('length', { min: 2, max: 50 })),
          birthDate: z.string(),
          occupation: z
            .string()
            .trim()
            .min(me.username && !me.occupation ? 0 : 1, tf('required'))
            .max(50, tf('length', { min: 1, max: 50 })),
          country: z.string(),
          region: z
            .string()
            .trim()
            .max(100, tf('length', { min: 0, max: 100 })),
          locale: z.string(),
          currency: z.string(),
          guardianName: z.string().trim(),
          guardianPhone: z.object({ countryCode: z.string(), number: z.string().trim() }),
          guardianAgree: z.boolean(),
        })
        .superRefine((v, ctx) => {
          const issue = (path: (string | number)[], message: string) =>
            ctx.addIssue({ code: 'custom', path, message });
          if (v.realName.length === 1) issue(['realName'], tf('length', { min: 2, max: 50 }));
          if (!isValidBirthDate(v.birthDate, today)) issue(['birthDate'], tf('invalidBirthDate'));
          const age = ageOn(v.birthDate, today);
          const becomesMinor =
            !me.isMinor && v.birthDate !== me.birthDate && age !== null && age < minorAgeThreshold;
          if (becomesMinor && minorPolicy === 'GUARDIAN_DECLARATION') {
            if (v.guardianName.length < 2)
              issue(['guardianName'], tf('length', { min: 2, max: 50 }));
            if (!isValidPhone(v.guardianPhone.countryCode, v.guardianPhone.number))
              issue(['guardianPhone', 'number'], tf('invalidPhone'));
            if (!v.guardianAgree) issue(['guardianAgree'], tf('mustAgree'));
          }
        }),
    [
      tf,
      today,
      me.isMinor,
      me.birthDate,
      me.username,
      me.realName,
      me.occupation,
      minorAgeThreshold,
      minorPolicy,
    ],
  );

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      nickname: me.nickname,
      realName: me.realName,
      birthDate: me.birthDate,
      occupation: me.occupation,
      country: me.country ?? '',
      region: me.region ?? '',
      locale: me.locale,
      currency: me.currency ?? '',
      guardianName: '',
      guardianPhone: { countryCode: defaultCallingCode(locale), number: '' },
      guardianAgree: false,
    },
  });

  const birthDate = useWatch({ control: form.control, name: 'birthDate' });
  const age = ageOn(birthDate, today);
  const becomesMinor =
    !me.isMinor && birthDate !== me.birthDate && age !== null && age < minorAgeThreshold;

  const onSubmit = form.handleSubmit(async (v) => {
    setResult(null);
    const dirty = form.formState.dirtyFields;
    const body = {
      ...(dirty.nickname && { nickname: v.nickname.trim() }),
      ...(dirty.realName && { realName: v.realName.trim() }),
      ...(dirty.birthDate && { birthDate: v.birthDate }),
      ...(dirty.occupation && { occupation: v.occupation.trim() }),
      ...(dirty.country && { country: v.country || null }),
      ...(dirty.region && { region: v.region.trim() || null }),
      ...(dirty.locale && { locale: v.locale }),
      ...(site.features.exchangeRates && dirty.currency && { currency: v.currency || null }),
      ...(becomesMinor &&
        site.guardianConsent && {
          guardian: {
            name: v.guardianName.trim(),
            phone: v.guardianPhone,
            consentVersion: site.guardianConsent.version,
          },
        }),
    };
    if (Object.keys(body).length === 0) {
      setResult({ tone: 'success', text: t('profileUnchanged') });
      return;
    }
    try {
      const updated = await call(() => api.PATCH('/api/v1/me', { body }));
      queryClient.setQueryData(ME_KEY, updated);
      form.reset({ ...v, guardianName: '', guardianAgree: false });
      setResult({ tone: 'success', text: t('profileSaved') });
    } catch (error) {
      const message = errorText(error);
      const onField = applyFieldError(
        error,
        form.setError,
        message,
        { MINOR_CONSENT_REQUIRED: 'guardianAgree' },
        { 'guardian.name': 'guardianName', 'guardian.phone.number': 'guardianPhone.number' },
      );
      if (!onField) setResult({ tone: 'error', text: message });
    }
  });

  const guardianAgreeError = form.formState.errors.guardianAgree?.message;

  return (
    <div className="space-y-6">
      <AvatarPanel />
      <MePanel title={t('profile')} description={t('profileIntro')}>
        <FormProvider {...form}>
          <form onSubmit={onSubmit} noValidate className="space-y-6">
            <div className="grid gap-5 sm:grid-cols-2">
              <TextField name="nickname" label={ta('nickname')} autoComplete="nickname" />
              {me.username && (
                <Field label={ta('username')}>
                  <p className="text-sm">{me.username}</p>
                </Field>
              )}
              <TextField
                name="realName"
                label={ta('realName')}
                autoComplete="name"
                optional={Boolean(me.username && !me.realName)}
              />
              <TextField
                name="birthDate"
                type="date"
                disabled={!!me.username}
                label={ta('birthDate')}
                max={today}
              />
              <TextField
                name="occupation"
                optional={Boolean(me.username && !me.occupation)}
                label={ta('occupation')}
              />
              <Field label={ta('country')} optional htmlFor="profile-country">
                <CountrySelect name="country" id="profile-country" />
              </Field>
              <TextField name="region" label={ta('region')} optional />
              <Field
                label={t('preferredLocale')}
                htmlFor="profile-locale"
                hint={t('preferredLocaleHint')}
              >
                <select id="profile-locale" {...form.register('locale')} className={inputClass()}>
                  {site.locales.map((item) => (
                    <option key={item.code} value={item.code} lang={item.code}>
                      {item.nativeName}
                    </option>
                  ))}
                </select>
              </Field>
              {site.features.exchangeRates && (
                <Field label={t('preferredCurrency')} optional htmlFor="profile-currency">
                  <select
                    id="profile-currency"
                    {...form.register('currency')}
                    className={inputClass()}
                  >
                    <option value="">{t('currencyFollowLocale')}</option>
                    {site.currencies.map((item) => (
                      <option key={item.code} value={item.code}>
                        {item.code} {item.symbol}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
            </div>

            {becomesMinor && (
              <fieldset className="space-y-5 rounded-md border border-amber-300 bg-amber-50/60 p-5">
                <legend className="px-1 text-sm font-semibold text-amber-900">
                  {ta('minorTitle')}
                </legend>
                {minorPolicy === 'BLOCK' ? (
                  <Alert tone="error">{ta('minorBlocked', { age: minorAgeThreshold })}</Alert>
                ) : (
                  <>
                    <p className="text-sm text-amber-900">
                      {ta('minorHint', { age: minorAgeThreshold })}
                    </p>
                    <TextField name="guardianName" label={ta('guardianName')} />
                    <PhoneFields name="guardianPhone" label={ta('guardianPhone')} />
                    <div>
                      <label className="flex items-start gap-2 text-sm">
                        <input
                          type="checkbox"
                          {...form.register('guardianAgree')}
                          className="mt-0.5 size-4 accent-navy"
                        />
                        <span>
                          {ta('guardianAgree')}
                          {site.guardianConsent && (
                            <Link
                              href={legalHref(site.guardianConsent.key)}
                              target="_blank"
                              rel="noreferrer"
                              className="font-medium text-navy underline underline-offset-2"
                            >
                              {ta('docTitle', { title: site.guardianConsent.title })}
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

            {result && <Alert tone={result.tone}>{result.text}</Alert>}
            <Button
              type="submit"
              loading={form.formState.isSubmitting}
              disabled={becomesMinor && minorPolicy === 'BLOCK'}
            >
              {tf('save')}
            </Button>
          </form>
        </FormProvider>
      </MePanel>

      <MePanel
        title={t('contacts')}
        actions={
          <Link href="/me/security" className="text-sm font-semibold text-navy hover:underline">
            {t('manage')}
          </Link>
        }
      >
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted">{t('phone')}</dt>
            <dd className="mt-1 flex items-center gap-2">
              {me.phone ? (
                <>
                  {me.phone.countryCode} {maskPhone(me.phone.number)}
                  <VerifiedBadge verified={me.phone.verified} />
                </>
              ) : (
                t('notSet')
              )}
            </dd>
          </div>
          <div>
            <dt className="text-muted">{t('email')}</dt>
            <dd className="mt-1 flex items-center gap-2">
              {me.email ? (
                <>
                  {maskEmail(me.email.address)}
                  <VerifiedBadge verified={me.email.verified} />
                </>
              ) : (
                t('notSet')
              )}
            </dd>
          </div>
        </dl>
      </MePanel>
    </div>
  );
}
