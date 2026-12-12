'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';
import { FormProvider, useFieldArray, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { Link, usePathname } from '@/i18n/navigation';
import { isValidEmail, isValidPhone } from '@/lib/account-rules';
import { api, call } from '@/lib/client';
import { publicLoginHref } from '@/lib/public-return';
import { useMe } from '@/lib/session';
import type { ArticlePreview, EnrollmentView } from '@/lib/types';
import { useErrorText } from '../account/errors';
import { defaultCallingCode, PhoneFields, TextField } from '../account/fields';
import { SuccessStamp } from '../brand/SuccessStamp';
import { Alert, Field, inputClass } from '../ui/form';

type Activity = NonNullable<ArticlePreview['activity']>;
const ID_TYPES = ['ID_CARD', 'PASSPORT', 'HK_MACAO_PERMIT', 'TAIWAN_PERMIT', 'OTHER'] as const;

interface Participant {
  name: string;
  birthDate: string;
  gender: '' | 'MALE' | 'FEMALE';
  idType: '' | (typeof ID_TYPES)[number];
  idNumber: string;
}

interface Values {
  contactName: string;
  contactPhone: { countryCode: string; number: string };
  contactEmail: string;
  organization: string;
  participantCount: string;
  participants: Participant[];
  remark: string;
}

const EMPTY: Participant = { name: '', birthDate: '', gender: '', idType: '', idNumber: '' };

/**
 * 培训、研学在线报名（11 月调整“活动报名表”）：联系人、电话、人数；活动要求逐人登记时按人数填写
 * 学员信息（证件号加密保存）。提交后给出报名号，在“我的 → 报名记录 → 活动报名”里查看。
 */
export function EnrollmentForm({
  articleId,
  activity,
  listQuery,
}: {
  articleId: string;
  activity: Activity;
  listQuery: Record<string, string>;
}) {
  const t = useTranslations('enroll');
  const tf = useTranslations('form');
  const locale = useLocale();
  const pathname = usePathname();
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const { me, loading } = useMe();
  const [result, setResult] = useState<EnrollmentView | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [idempotencyKey] = useState(() =>
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : String(Date.now()),
  );
  const max = Math.max(
    1,
    Math.min(activity.maxPerEnrollment || 50, activity.remainingQuota ?? Number.POSITIVE_INFINITY),
  );

  const schema = useMemo(() => {
    const text = (min: number, limit: number) =>
      z
        .string()
        .trim()
        .min(min, min > 0 ? tf('required') : undefined)
        .max(limit, tf('length', { min, max: limit }));
    const participant = z.object({
      name: text(1, 50),
      birthDate: z.string(),
      gender: z.string(),
      idType: z.string(),
      idNumber: z
        .string()
        .trim()
        .max(40, tf('length', { min: 0, max: 40 })),
    });
    return z.object({
      contactName: text(1, 50),
      contactPhone: z
        .object({ countryCode: z.string(), number: z.string().trim() })
        .refine((phone) => isValidPhone(phone.countryCode, phone.number), {
          message: tf('invalidPhone'),
          path: ['number'],
        }),
      contactEmail: z
        .string()
        .trim()
        .refine((value) => value === '' || isValidEmail(value), tf('invalidEmail')),
      organization: text(0, 100),
      participantCount: z
        .string()
        .trim()
        .refine(
          (value) => /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= max,
          t('countInvalid', { max }),
        ),
      participants: z.array(participant),
      remark: text(0, 500),
    });
  }, [max, t, tf]);

  const verifiedPhone = me?.phone?.verified ? me.phone : null;
  const form = useForm<Values>({
    resolver: zodResolver(schema) as never,
    defaultValues: {
      contactName: '',
      contactPhone: { countryCode: defaultCallingCode(locale), number: '' },
      contactEmail: '',
      organization: '',
      participantCount: '1',
      participants: activity.collectParticipants ? [{ ...EMPTY }] : [],
      remark: '',
    },
  });
  // 登录信息晚于表单就绪时，补上联系人姓名、已验证手机号和邮箱
  useEffect(() => {
    if (!me || form.formState.isDirty) return;
    form.reset({
      ...form.getValues(),
      contactName: me.realName || me.nickname || '',
      contactPhone: {
        countryCode: verifiedPhone?.countryCode ?? defaultCallingCode(locale),
        number: verifiedPhone?.number ?? '',
      },
      contactEmail: me.email?.address ?? '',
    });
  }, [me, verifiedPhone, locale, form]);

  const participants = useFieldArray({ control: form.control, name: 'participants' });
  const count = useWatch({ control: form.control, name: 'participantCount' });
  // 逐人登记时，学员表随人数增减
  useEffect(() => {
    if (!activity.collectParticipants) return;
    const wanted = Math.min(max, Math.max(1, Number.parseInt(count, 10) || 1));
    const current = participants.fields.length;
    if (wanted > current)
      participants.append(Array.from({ length: wanted - current }, () => ({ ...EMPTY })));
    else if (wanted < current)
      participants.remove(Array.from({ length: current - wanted }, (_, i) => wanted + i));
  }, [count, max, activity.collectParticipants, participants]);

  if (activity.registrationMode !== 'ONLINE' || activity.registrationStatus !== 'OPEN') return null;

  if (!me)
    return (
      <section id="enroll" className="card scroll-mt-24 p-6">
        <h2 className="font-serif text-xl font-bold text-navy">{t('title')}</h2>
        <p className="mt-2 text-sm text-muted">{loading ? t('checking') : t('loginFirst')}</p>
        {!loading && (
          <Link
            href={publicLoginHref(pathname, new URLSearchParams(listQuery), '#enroll')}
            className="btn btn-flag mt-5"
          >
            {t('login')}
          </Link>
        )}
      </section>
    );

  if (result)
    return (
      <section id="enroll" className="card scroll-mt-24 px-6 py-10">
        <SuccessStamp stamp={t('stamp')}>
          <p className="mt-6 font-serif text-xl font-bold text-navy">
            {t(`done.${result.status}`)}
          </p>
          <p className="mt-5 text-xs text-muted">{t('number')}</p>
          <p className="font-num text-2xl tracking-widest text-navy">{result.no}</p>
          <Link href="/me/registrations?tab=activities" className="btn btn-flag mt-8">
            {t('viewMine')}
          </Link>
        </SuccessStamp>
      </section>
    );

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null);
    const body = {
      articleId,
      contactName: values.contactName,
      contactPhone: values.contactPhone,
      ...(values.contactEmail ? { contactEmail: values.contactEmail } : {}),
      ...(values.organization ? { organization: values.organization } : {}),
      participantCount: Number(values.participantCount),
      ...(activity.collectParticipants
        ? {
            participants: values.participants.map((item) => ({
              name: item.name,
              ...(item.birthDate ? { birthDate: item.birthDate } : {}),
              ...(item.gender ? { gender: item.gender } : {}),
              ...(item.idType ? { idType: item.idType } : {}),
              ...(item.idNumber ? { idNumber: item.idNumber } : {}),
            })),
          }
        : {}),
      ...(values.remark ? { remark: values.remark } : {}),
    };
    try {
      const saved = await call(() =>
        api.POST('/api/v1/enrollments', {
          params: { header: { 'Idempotency-Key': idempotencyKey } },
          body,
        }),
      );
      void queryClient.invalidateQueries({ queryKey: ['my-enrollments'] });
      setResult(saved);
    } catch (error) {
      setFormError(errorText(error));
    }
  });
  const errors = form.formState.errors;

  return (
    <FormProvider {...form}>
      <form id="enroll" onSubmit={onSubmit} noValidate className="card scroll-mt-24 space-y-6 p-6">
        <div>
          <h2 className="font-serif text-xl font-bold text-navy">{t('title')}</h2>
          <p className="mt-1 text-sm text-muted">
            {activity.remainingQuota != null
              ? t('remaining', { count: activity.remainingQuota })
              : t('intro')}
          </p>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField name="contactName" label={t('contactName')} autoComplete="name" />
          <PhoneFields name="contactPhone" label={t('contactPhone')} />
          <TextField
            name="contactEmail"
            label={t('contactEmail')}
            type="email"
            autoComplete="email"
            optional
          />
          <TextField
            name="organization"
            label={t('organization')}
            hint={t('organizationHint')}
            optional
          />
          <TextField
            name="participantCount"
            label={t('count')}
            type="number"
            hint={t('countHint', { max })}
          />
        </div>
        {activity.collectParticipants && participants.fields.length > 0 && (
          <fieldset className="space-y-4">
            <legend className="font-semibold text-navy">{t('participants')}</legend>
            <p className="text-xs text-muted">{t('participantsHint')}</p>
            {participants.fields.map((field, index) => (
              <div
                key={field.id}
                className="grid gap-4 rounded-card bg-surface p-4 sm:grid-cols-2 lg:grid-cols-5"
              >
                <TextField
                  name={`participants.${index}.name`}
                  label={t('participantName', { n: index + 1 })}
                />
                <TextField
                  name={`participants.${index}.birthDate`}
                  label={t('birthDate')}
                  type="date"
                  optional
                />
                <Field label={t('gender')} htmlFor={`gender-${field.id}`} optional>
                  <select
                    id={`gender-${field.id}`}
                    {...form.register(`participants.${index}.gender`)}
                    className={inputClass(false)}
                  >
                    <option value="">—</option>
                    <option value="MALE">{t('male')}</option>
                    <option value="FEMALE">{t('female')}</option>
                  </select>
                </Field>
                <Field label={t('idType')} htmlFor={`id-type-${field.id}`} optional>
                  <select
                    id={`id-type-${field.id}`}
                    {...form.register(`participants.${index}.idType`)}
                    className={inputClass(false)}
                  >
                    <option value="">—</option>
                    {ID_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {t(`idTypes.${type}`)}
                      </option>
                    ))}
                  </select>
                </Field>
                <TextField name={`participants.${index}.idNumber`} label={t('idNumber')} optional />
              </div>
            ))}
          </fieldset>
        )}
        <Field label={t('remark')} htmlFor="enroll-remark" optional error={errors.remark?.message}>
          <textarea
            id="enroll-remark"
            rows={3}
            {...form.register('remark')}
            className={inputClass(Boolean(errors.remark))}
          />
        </Field>
        {formError && <Alert tone="error">{formError}</Alert>}
        <div className="flex flex-wrap items-center gap-4">
          <button
            type="submit"
            disabled={form.formState.isSubmitting}
            className="btn btn-flag disabled:cursor-wait disabled:opacity-60"
          >
            {form.formState.isSubmitting ? t('submitting') : t('submit')}
          </button>
          <p className="text-xs text-muted">{t('privacy')}</p>
        </div>
      </form>
    </FormProvider>
  );
}
