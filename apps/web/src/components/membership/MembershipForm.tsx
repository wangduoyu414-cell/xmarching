'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo, useState, type ReactNode } from 'react';
import { FormProvider, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { Link } from '@/i18n/navigation';
import { maskEmail, maskPhone } from '@/lib/account-rules';
import { api, call, type ConsentKey, type Me } from '@/lib/client';
import { legalHref } from '@/lib/legal';
import {
  ID_TYPES,
  isValidIdNumber,
  MEMBER_ROLES,
  MEMBER_TYPES,
  needsOrganization,
  normalizeIdNumber,
  type IdType,
  type Membership,
  type MemberRole,
  type MemberType,
} from '@/lib/membership';
import { ME_KEY } from '@/lib/session';
import { applyFieldError, useErrorText } from '../account/errors';
import { QueryRetry } from '../account/QueryRetry';
import { CountrySelect, TextField } from '../account/fields';
import { useSite } from '../providers/AppProviders';
import { Alert, Button, Field, inputClass, Segmented } from '../ui/form';
import { MEMBERSHIP_KEY, useMembershipLevels } from './hooks';

interface Values {
  type: MemberType;
  role: MemberRole;
  organizationName: string;
  levelCode: string;
  realName: string;
  idType: IdType;
  idNumber: string;
  country: string;
  region: string;
  occupation: string;
  remark: string;
  agree: boolean;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="min-w-0 space-y-5">
      <legend className="mb-1 border-l-[3px] border-teng pl-2.5 text-base font-semibold text-navy">
        {title}
      </legend>
      {children}
    </fieldset>
  );
}

/**
 * 会员登记表（04 文档 §6.1）。联系方式使用账号里已验证的手机号、邮箱，不在这里另填；
 * 证件号前端先按后端同样的规则校验，后端加密保存、查重。
 */
export function MembershipForm({
  me,
  onSubmitted,
}: {
  me: Me;
  onSubmitted?: (membership: Membership) => void;
}) {
  const t = useTranslations('membership');
  const ta = useTranslations('account');
  const tf = useTranslations('form');
  const locale = useLocale();
  const site = useSite();
  const levels = useMembershipLevels();
  const queryClient = useQueryClient();
  const errorText = useErrorText();
  const [formError, setFormError] = useState<string | null>(null);
  // 幂等键（01 文档 §11）：失败的请求后端会释放这个键，改完再提交可以沿用；成功后表单换成登记结果
  const [idempotencyKey] = useState(() => crypto.randomUUID());

  const phone = me.phone?.verified ? me.phone : null;
  const email = me.email?.verified ? me.email : null;
  const hasContact = !!phone || !!email;

  const schema = useMemo(
    () =>
      z
        .object({
          type: z.enum(MEMBER_TYPES),
          role: z.enum(MEMBER_ROLES),
          organizationName: z
            .string()
            .trim()
            .max(100, tf('length', { min: 1, max: 100 })),
          levelCode: z.string(),
          realName: z
            .string()
            .trim()
            .min(2, tf('length', { min: 2, max: 50 }))
            .max(50, tf('length', { min: 2, max: 50 })),
          idType: z.enum(ID_TYPES),
          idNumber: z.string(),
          country: z.string().min(1, tf('required')),
          region: z
            .string()
            .trim()
            .min(1, tf('required'))
            .max(100, tf('length', { min: 1, max: 100 })),
          occupation: z
            .string()
            .trim()
            .min(1, tf('required'))
            .max(50, tf('length', { min: 1, max: 50 })),
          remark: z
            .string()
            .trim()
            .max(500, tf('length', { min: 0, max: 500 })),
          agree: z.boolean().refine(Boolean, { message: tf('mustAgree') }),
        })
        .superRefine((values, ctx) => {
          if (!isValidIdNumber(values.idType, values.idNumber))
            ctx.addIssue({ code: 'custom', path: ['idNumber'], message: t('invalidIdNumber') });
          if (needsOrganization(values.type, values.role) && !values.organizationName.trim())
            ctx.addIssue({ code: 'custom', path: ['organizationName'], message: tf('required') });
        }),
    [t, tf],
  );

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      type: 'INDIVIDUAL',
      role: 'ENTHUSIAST',
      organizationName: '',
      levelCode: '',
      realName: me.realName,
      idType: me.country === 'CN' || (!me.country && locale === 'zh-CN') ? 'ID_CARD' : 'PASSPORT',
      idNumber: '',
      country: me.country ?? (locale === 'zh-CN' ? 'CN' : ''),
      region: me.region ?? '',
      occupation: me.occupation,
      remark: '',
      agree: false,
    },
  });
  const [type, role] = useWatch({ control: form.control, name: ['type', 'role'] });
  const enabledLevels = levels.data ?? [];

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null);
    try {
      const created = await call(() =>
        api.POST('/api/v1/memberships', {
          params: { header: { 'Idempotency-Key': idempotencyKey } },
          body: {
            levelCode: values.levelCode || undefined,
            type: values.type,
            role: values.role,
            realName: values.realName.trim(),
            idType: values.idType,
            idNumber: normalizeIdNumber(values.idType, values.idNumber),
            country: values.country,
            region: values.region.trim(),
            occupation: values.occupation.trim(),
            organizationName: needsOrganization(values.type, values.role)
              ? values.organizationName.trim()
              : undefined,
            remark: values.remark.trim() || undefined,
            consents: site.membershipConsents.map(({ key, version }) => ({
              key: key as ConsentKey,
              version,
            })),
          },
        }),
      );
      queryClient.setQueryData(MEMBERSHIP_KEY, created);
      await queryClient.invalidateQueries({ queryKey: ME_KEY });
      onSubmitted?.(created);
    } catch (error) {
      if (error instanceof ApiError && error.code === 'MEMBERSHIP_EXISTS')
        void queryClient.invalidateQueries({ queryKey: MEMBERSHIP_KEY });
      const message = errorText(error);
      if (!applyFieldError(error, form.setError, message, { ID_NUMBER_IN_USE: 'idNumber' }))
        setFormError(message);
    }
  });

  const agreeError = form.formState.errors.agree?.message;
  const consentLinks = site.membershipConsents.map((item, index) => (
    <span key={item.key}>
      {index > 0 && ta('and')}
      <Link
        href={legalHref(item.key)}
        target="_blank"
        rel="noreferrer"
        className="font-medium text-navy underline underline-offset-2"
      >
        {ta('docTitle', { title: item.title })}
      </Link>
    </span>
  ));

  if (
    !['MEMBERSHIP_NOTICE', 'ID_INFO_NOTICE'].every((key) =>
      site.membershipConsents.some((page) => page.key === key),
    )
  ) {
    return <Alert tone="warning">{t('termsUnavailable')}</Alert>;
  }
  if (!hasContact)
    return (
      <Alert tone="warning">
        {t('noVerifiedContact')}{' '}
        <Link href="/me/security" className="font-semibold underline">
          {t('goVerify')}
        </Link>
      </Alert>
    );

  return (
    <FormProvider {...form}>
      <form onSubmit={onSubmit} noValidate className="space-y-8">
        <Section title={t('sectionMember')}>
          <Segmented
            label={t('type')}
            value={type}
            onChange={(value) => form.setValue('type', value)}
            options={MEMBER_TYPES.map((value) => ({ value, label: t(`types.${value}`) }))}
          />
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label={t('role')} htmlFor="membership-role">
              <select id="membership-role" {...form.register('role')} className={inputClass()}>
                {MEMBER_ROLES.map((value) => (
                  <option key={value} value={value}>
                    {t(`roles.${value}`)}
                  </option>
                ))}
              </select>
            </Field>
            {enabledLevels.length > 1 && (
              <Field label={t('level')} htmlFor="membership-level">
                <select
                  id="membership-level"
                  {...form.register('levelCode')}
                  className={inputClass()}
                >
                  <option value="">{t('levelDefault')}</option>
                  {enabledLevels.map((level) => (
                    <option key={level.code} value={level.code}>
                      {level.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
          </div>
          {levels.isError && <QueryRetry query={levels} />}
          {needsOrganization(type, role) && (
            <TextField name="organizationName" label={t('organizationName')} />
          )}
        </Section>

        <Section title={t('sectionIdentity')}>
          <div className="grid gap-5 sm:grid-cols-2">
            <TextField
              name="realName"
              label={t('realName')}
              hint={t('realNameHint')}
              autoComplete="name"
            />
            <Field label={t('idType')} htmlFor="membership-id-type">
              <select id="membership-id-type" {...form.register('idType')} className={inputClass()}>
                {ID_TYPES.map((value) => (
                  <option key={value} value={value}>
                    {t(`idTypes.${value}`)}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <TextField
            name="idNumber"
            label={t('idNumber')}
            hint={t('idNumberHint')}
            autoComplete="off"
          />
          <div className="rounded-md bg-surface px-4 py-3 text-sm">
            <p className="font-medium text-ink">{t('contacts')}</p>
            <p className="mt-1 text-muted">
              {[
                phone && `${phone.countryCode} ${maskPhone(phone.number)}`,
                email && maskEmail(email.address),
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <p className="mt-1 text-xs text-muted">
              {t('contactsHint')}{' '}
              <Link href="/me/security" className="text-navy underline">
                {t('contactsChange')}
              </Link>
            </p>
          </div>
        </Section>

        <Section title={t('sectionOther')}>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field
              label={t('country')}
              htmlFor="membership-country"
              error={form.formState.errors.country?.message}
            >
              <CountrySelect
                name="country"
                id="membership-country"
                invalid={!!form.formState.errors.country}
              />
            </Field>
            <TextField name="region" label={t('region')} />
            <TextField name="occupation" label={t('occupation')} />
          </div>
          <Field label={t('remark')} optional htmlFor="membership-remark" hint={t('remarkHint')}>
            <textarea
              id="membership-remark"
              rows={3}
              {...form.register('remark')}
              className={inputClass(!!form.formState.errors.remark)}
            />
          </Field>
        </Section>

        <div>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              {...form.register('agree')}
              className="mt-0.5 size-4 accent-navy"
            />
            <span>
              {ta('agree')}
              {consentLinks}
            </span>
          </label>
          {agreeError && <p className="mt-1.5 text-sm text-accent">{agreeError}</p>}
        </div>
        {formError && <Alert tone="error">{formError}</Alert>}
        <Button
          type="submit"
          variant="accent"
          loading={form.formState.isSubmitting}
          className="w-full py-3 text-base sm:w-auto sm:px-10"
        >
          {t('submit')}
        </Button>
      </form>
    </FormProvider>
  );
}
