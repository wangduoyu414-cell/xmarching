'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { isImageFile, useImageCrop } from '@xmarching/image-editor';
import { ApiError } from '@xmarching/api-types';
import { clsx } from 'clsx';
import { FileText, Loader2, Paperclip, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FormProvider, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { Link, usePathname } from '@/i18n/navigation';
import { isValidEmail, isValidPhone } from '@/lib/account-rules';
import { api, call, type Me } from '@/lib/client';
import { fileSize } from '@/lib/file-size';
import { useMe } from '@/lib/session';
import type { EventDetail, RegistrationView } from '@/lib/types';
import { uploadFile } from '@/lib/upload';
import { useErrorText } from '../account/errors';
import { useCompleteProfile } from '../account/CompleteProfile';
import { CountrySelect, defaultCallingCode, PhoneFields, TextField } from '../account/fields';
import { EmptyState } from '../brand/EmptyState';
import { StepBar } from '../brand/StepBar';
import { SuccessStamp } from '../brand/SuccessStamp';
import { useCurrency } from '../CurrencyProvider';
import { useMembership } from '../membership/hooks';
import { Price } from '../Price';
import { Alert, Button, Field, inputClass } from '../ui/form';
import { canEditEntry } from './entry-status';
import { QuoteLines } from './QuoteLines';

export type RegistrationEvent = Pick<
  EventDetail,
  'id' | 'slug' | 'name' | 'divisions' | 'feeUnit' | 'allowInvitationLetter'
>;

interface Values {
  divisionCode: string;
  memberCount: string;
  memberNo: string;
  teamName: string;
  organization: string;
  country: string;
  city: string;
  leaderName: string;
  leaderPhone: { countryCode: string; number: string };
  leaderEmail: string;
  programTitle: string;
  needInvitationLetter: boolean;
  teamIntro: string;
  remark: string;
}
type Attachment = { id: string; name: string; size: number };
type TeamPhoto = { id: string; url: string };

/** 每一步要校验的字段；第 4 步只核对，不再有输入 */
const STEP_FIELDS: (keyof Values)[][] = [
  ['divisionCode', 'memberCount', 'memberNo'],
  [
    'teamName',
    'organization',
    'country',
    'city',
    'leaderName',
    'leaderPhone',
    'leaderEmail',
    'programTitle',
    'needInvitationLetter',
    'teamIntro',
  ],
  ['remark'],
];
/** 与后端默认设置一致（registration.config.maxAttachments）；超过时后端也会拒绝 */
const MAX_FILES = 5;
/** 后端允许的报名材料：PDF、JPG/PNG 图片、Word（.docx）、Excel（.xlsx） */
const ACCEPT = '.pdf,.jpg,.jpeg,.png,.docx,.xlsx';

function Spinner() {
  return (
    <div className="flex justify-center py-16 text-navy/50">
      <Loader2 className="size-8 animate-spin" aria-hidden="true" />
    </div>
  );
}

/**
 * 在线报名：SET 1 选组别 → SET 2 队伍与领队 → SET 3 材料 → SET 4 核对报价并提交。
 * 需要登录；带 editNo 时是修改一条待审核或未通过的报名（未通过的修改后重新提交）。
 */
export function RegistrationWizard({
  event,
  editNo,
}: {
  event: RegistrationEvent;
  editNo?: string;
}) {
  const t = useTranslations('registration');
  const pathname = usePathname();
  const locale = useLocale();
  const errorText = useErrorText();
  const { me, loading } = useMe({ required: true });
  const existing = useQuery({
    queryKey: ['registration', editNo, me?.id, locale],
    queryFn: ({ signal }) =>
      call(() =>
        api.GET('/api/v1/registrations/{no}', { params: { path: { no: editNo ?? '' } }, signal }),
      ),
    gcTime: 0,
    enabled: !!editNo && !!me,
    retry: false,
  });

  if (loading || (editNo && me && existing.isLoading)) return <Spinner />;
  if (!me)
    return (
      <EmptyState
        text={t('loginRequired')}
        action={
          <Link href={`/login?from=${encodeURIComponent(pathname)}`} className="btn btn-flag">
            {t('login')}
          </Link>
        }
      />
    );
  if (!editNo) return <WizardForm key={me.id} event={event} me={me} />;

  const entry = existing.isSuccess ? existing.data : undefined;
  if (!entry || entry.event.id !== event.id || !canEditEntry(entry.status))
    return (
      <EmptyState
        text={existing.error ? errorText(existing.error) : t('notEditable')}
        action={
          <Link
            href={entry ? `/me/registrations/${entry.no}` : '/me/registrations'}
            className="btn btn-navy"
          >
            {t('viewRegistration')}
          </Link>
        }
      />
    );
  return <WizardForm key={me.id + ':' + editNo} event={event} me={me} entry={entry} />;
}

function WizardForm({
  event,
  me,
  entry,
}: {
  event: RegistrationEvent;
  me: Me;
  entry?: RegistrationView;
}) {
  const t = useTranslations('registration');
  const th = useTranslations('home');
  const pages = useTranslations('pages');
  const tf = useTranslations('form');
  const locale = useLocale();
  const crop = useImageCrop(locale, 'web');
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const membership = useMembership(true);
  const { enabled: exchangeRates, currency } = useCurrency();
  const top = useRef<HTMLFormElement>(null);
  const [step, setStep] = useState(0);
  const [checkingStep, setCheckingStep] = useState(false);
  const profile = useCompleteProfile();
  const [files, setFiles] = useState<Attachment[]>(
    () => entry?.attachments.map(({ id, name, size }) => ({ id, name, size })) ?? [],
  );
  const [uploading, setUploading] = useState(false);
  // 队伍照片使用私有报名附件，仅供报名人和审核人员查看。
  const [teamPhoto, setTeamPhoto] = useState<TeamPhoto | null>(() =>
    entry?.teamPhoto ? { id: entry.teamPhoto.id, url: entry.teamPhoto.url } : null,
  );
  const [photoUploading, setPhotoUploading] = useState(false);
  useEffect(
    () => () => {
      if (teamPhoto?.url.startsWith('blob:')) URL.revokeObjectURL(teamPhoto.url);
    },
    [teamPhoto?.url],
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [result, setResult] = useState<RegistrationView | null>(null);
  // 失败时后端会释放这个键，原样重试是安全的；成功后整个表单换成结果页
  const [idempotencyKey] = useState(() => crypto.randomUUID());

  // 长度与后端 RegistrationInputDto 一致
  const schema = useMemo(() => {
    const text = (min: number, max: number) =>
      z
        .string()
        .trim()
        .min(1, tf('required'))
        .min(min, tf('length', { min, max }))
        .max(max, tf('length', { min, max }));
    const optional = (max: number) =>
      z
        .string()
        .trim()
        .max(max, tf('length', { min: 0, max }));
    return z.object({
      divisionCode: event.divisions.length > 0 ? z.string().min(1, tf('required')) : z.string(),
      memberCount: z
        .string()
        .trim()
        .refine(
          (value) => /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 500,
          t('memberCountInvalid'),
        ),
      memberNo: optional(20),
      teamName: text(2, 100),
      organization: optional(100),
      country: z.string().min(1, tf('required')),
      city: text(1, 50),
      leaderName: text(2, 50),
      leaderPhone: z
        .object({ countryCode: z.string(), number: z.string().trim() })
        .refine((phone) => isValidPhone(phone.countryCode, phone.number), {
          message: tf('invalidPhone'),
          path: ['number'],
        }),
      leaderEmail: z.string().trim().refine(isValidEmail, tf('invalidEmail')),
      programTitle: optional(100),
      needInvitationLetter: z.boolean(),
      teamIntro: optional(1000),
      remark: optional(500),
    });
  }, [event.divisions.length, t, tf]);

  const verifiedPhone = me.phone?.verified ? me.phone : null;
  const form = useForm<Values>({
    resolver: zodResolver(schema) as never,
    defaultValues: entry
      ? {
          divisionCode: entry.division?.code ?? '',
          memberCount: String(entry.memberCount),
          memberNo: entry.memberNo ?? '',
          teamName: entry.teamName,
          organization: entry.organization ?? '',
          country: entry.country.code,
          city: entry.city,
          leaderName: entry.leaderName,
          leaderPhone: entry.leaderPhone,
          leaderEmail: entry.leaderEmail,
          programTitle: entry.programTitle ?? '',
          needInvitationLetter: entry.needInvitationLetter,
          teamIntro: entry.teamIntro ?? '',
          remark: entry.remark ?? '',
        }
      : {
          divisionCode: event.divisions.length === 1 ? event.divisions[0]!.code : '',
          memberCount: '',
          memberNo: '',
          teamName: '',
          organization: '',
          country: me.country ?? '',
          city: '',
          leaderName: me.realName || me.nickname,
          leaderPhone: {
            countryCode: verifiedPhone?.countryCode ?? defaultCallingCode(locale),
            number: verifiedPhone?.number ?? '',
          },
          leaderEmail: me.email?.address ?? '',
          programTitle: '',
          needInvitationLetter: false,
          teamIntro: '',
          remark: '',
        },
  });
  const [divisionCode, memberCount, memberNo] = useWatch({
    control: form.control,
    name: ['divisionCode', 'memberCount', 'memberNo'],
  });

  const quoteKey = [
    'registration-quote',
    event.id,
    divisionCode,
    memberCount.trim(),
    memberNo.trim(),
    currency,
  ];
  const fetchQuote = () =>
    call(() =>
      api.POST('/api/v1/registrations/quote', {
        body: {
          eventId: event.id,
          ...(divisionCode ? { divisionCode } : {}),
          memberCount: Number(memberCount),
          ...(memberNo.trim() ? { memberNo: memberNo.trim() } : {}),
          displayCurrency: currency,
        },
      }),
    );
  const quote = useQuery({
    queryKey: quoteKey,
    queryFn: fetchQuote,
    enabled: step === 3,
    retry: false,
  });

  if (result)
    return (
      <div className="card px-6 py-12">
        <SuccessStamp stamp={t('stamp')}>
          <p className="mt-6 font-serif text-xl font-bold text-navy">
            {!entry
              ? t('submitted')
              : entry.status === 'REJECTED'
                ? t('resubmitted')
                : t('updated')}
          </p>
          <p className="mt-2 max-w-md text-sm text-muted">{t('submittedHint')}</p>
          <p className="mt-5 text-xs text-muted">{t('entryNo')}</p>
          <p className="font-num text-2xl tracking-widest text-brass-dark">{result.no}</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link href={`/me/registrations/${result.no}`} className="btn btn-flag">
              {t('viewRegistration')}
            </Link>
            <Link href={`/events/${event.slug}`} className="btn btn-ghost">
              {t('backToEvent')}
            </Link>
          </div>
        </SuccessStamp>
      </div>
    );

  const go = (to: number) => {
    setStep(to);
    const node = top.current;
    node?.focus({ preventScroll: true });
    if (node && node.getBoundingClientRect().top < 88)
      node.scrollIntoView({
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'instant'
          : 'smooth',
        block: 'start',
      });
  };

  const next = async () => {
    if (checkingStep || uploading || photoUploading || step >= 3) return;
    setFormError(null);
    setCheckingStep(true);
    try {
      if (!(await form.trigger(STEP_FIELDS[step], { shouldFocus: true }))) return;
      // 会员编号在第一步就核对，免得到最后一步才发现填错。
      if (step === 0 && memberNo.trim()) {
        try {
          await queryClient.fetchQuery({ queryKey: quoteKey, queryFn: fetchQuote });
        } catch (error) {
          if (error instanceof ApiError && error.code === 'MEMBER_NO_INVALID') {
            form.setError('memberNo', { message: errorText(error) }, { shouldFocus: true });
            return;
          }
          // 其他问题（如名额已满）在核对页统一显示。
        }
      }
      go(step + 1);
    } finally {
      setCheckingStep(false);
    }
  };

  const addFiles = async (list: FileList | null) => {
    if (!list) return;
    setFormError(null);
    setUploading(true);
    try {
      let remaining = MAX_FILES - files.length;
      for (const source of Array.from(list)) {
        if (remaining <= 0) break;
        const file = isImageFile(source) ? await crop.editFile(source) : source;
        if (!file) continue;
        const uploaded = await uploadFile(file, 'REGISTRATION_ATTACHMENT');
        remaining--;
        setFiles((current) => [
          ...current,
          { id: uploaded.id, name: uploaded.name, size: uploaded.size },
        ]);
      }
    } catch (error) {
      setFormError(errorText(error));
    } finally {
      setUploading(false);
    }
  };

  const pickTeamPhoto = async (list: FileList | null) => {
    const source = list?.[0];
    if (!source || !isImageFile(source)) return;
    setFormError(null);
    setPhotoUploading(true);
    try {
      const file = await crop.editFile(source);
      if (!file) return;
      const uploaded = await uploadFile(file, 'REGISTRATION_ATTACHMENT');
      setTeamPhoto({ id: uploaded.id, url: uploaded.url ?? URL.createObjectURL(file) });
    } catch (error) {
      setFormError(errorText(error));
    } finally {
      setPhotoUploading(false);
    }
  };

  const canSubmit =
    step === 3 &&
    quote.isSuccess &&
    !!quote.data &&
    !quote.isFetching &&
    !uploading &&
    !photoUploading;
  const onSubmit = form.handleSubmit(async (values) => {
    if (!canSubmit) return;
    setFormError(null);
    // 表单值已经过 schema 去除首尾空格；可选项留空就不传，后端存为空
    const body = {
      ...(values.divisionCode ? { divisionCode: values.divisionCode } : {}),
      memberCount: Number(values.memberCount),
      ...(values.memberNo ? { memberNo: values.memberNo } : {}),
      displayCurrency: currency,
      teamName: values.teamName,
      ...(values.organization ? { organization: values.organization } : {}),
      country: values.country,
      city: values.city,
      leaderName: values.leaderName,
      leaderPhone: values.leaderPhone,
      leaderEmail: values.leaderEmail,
      ...(values.programTitle ? { programTitle: values.programTitle } : {}),
      needInvitationLetter: event.allowInvitationLetter && values.needInvitationLetter,
      attachments: files.map((file) => file.id),
      ...(values.remark ? { remark: values.remark } : {}),
      // 队伍照片和简介可以清空：修改时传 null
      teamPhotoFileId: teamPhoto?.id ?? null,
      teamIntro: values.teamIntro || null,
    };
    try {
      const saved = entry
        ? await call(() =>
            api.PUT('/api/v1/registrations/{no}', {
              params: { path: { no: entry.no }, header: { 'Idempotency-Key': idempotencyKey } },
              body,
            }),
          )
        : await call(() =>
            api.POST('/api/v1/registrations', {
              params: { header: { 'Idempotency-Key': idempotencyKey } },
              body: { eventId: event.id, ...body },
            }),
          );
      queryClient.setQueryData(['registration', saved.no, me.id, locale], saved);
      void queryClient.invalidateQueries({ queryKey: ['my-registrations'] });
      setResult(saved);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      if (profile.request(error, () => void onSubmit())) return;
      setFormError(errorText(error));
    }
  });

  const ownNumber = membership.data?.status === 'APPROVED' ? membership.data.memberNo : null;
  const division = event.divisions.find((item) => item.code === divisionCode);
  const values = form.getValues();
  const errors = form.formState.errors;

  return (
    <FormProvider {...form}>
      {crop.dialog}
      {profile.dialog}
      <form
        ref={top}
        tabIndex={-1}
        aria-label={t('title')}
        onSubmit={(ev) => {
          ev.preventDefault();
          if (step < 3) return void next();
          if (canSubmit && !form.formState.isSubmitting) void onSubmit(ev);
        }}
        noValidate
        className="scroll-mt-24 space-y-8 [overflow-wrap:anywhere]"
      >
        <StepBar steps={[t('step1'), t('step2'), t('step3'), t('step4')]} current={step} />

        {step === 0 && (
          <fieldset className="space-y-6 card p-5 sm:p-6">
            <legend className="px-1 font-serif text-lg font-bold text-navy">{t('step1')}</legend>
            {event.divisions.length > 0 && (
              <div>
                <p id="division-label" className="mb-1.5 text-sm font-medium text-ink">
                  {t('division')}
                </p>
                <div
                  role="radiogroup"
                  aria-labelledby="division-label"
                  className="grid gap-2 sm:grid-cols-2"
                >
                  {event.divisions.map((item) => (
                    <label
                      key={item.code}
                      className={clsx(
                        'flex cursor-pointer items-center justify-between gap-3 border p-3 text-sm transition-colors',
                        divisionCode === item.code
                          ? 'border-navy bg-navy/5'
                          : 'border-line hover:border-navy',
                      )}
                    >
                      <span className="flex items-center gap-2">
                        <input type="radio" value={item.code} {...form.register('divisionCode')} />
                        {item.name}
                      </span>
                      {item.price && (
                        <span className="text-right">
                          <Price
                            price={item.price}
                            className="font-num text-base text-brass-dark"
                          />
                          <span className="block text-xs text-muted">
                            {event.feeUnit === 'PER_TEAM' ? th('perTeam') : th('perPerson')}
                          </span>
                        </span>
                      )}
                    </label>
                  ))}
                </div>
                {errors.divisionCode?.message && (
                  <p role="alert" className="mt-1.5 text-sm text-accent">
                    {errors.divisionCode.message}
                  </p>
                )}
              </div>
            )}
            <TextField
              name="memberCount"
              type="number"
              label={t('memberCount')}
              hint={t('memberCountHint')}
            />
            <TextField
              name="memberNo"
              label={t('memberNo')}
              optional
              hint={ownNumber ? t('memberNoOwn', { no: ownNumber }) : t('memberNoHint')}
            />
          </fieldset>
        )}

        {step === 1 && (
          <fieldset className="space-y-5 card p-5 sm:p-6">
            <legend className="px-1 font-serif text-lg font-bold text-navy">{t('step2')}</legend>
            <TextField name="teamName" label={t('teamName')} />
            <TextField name="organization" label={t('organization')} optional />
            <div className="grid gap-5 sm:grid-cols-2">
              <Field
                label={t('country')}
                htmlFor="registration-country"
                error={errors.country?.message}
              >
                <CountrySelect
                  name="country"
                  id="registration-country"
                  invalid={!!errors.country}
                />
              </Field>
              <TextField name="city" label={t('city')} autoComplete="address-level2" />
            </div>
            <TextField name="leaderName" label={t('leaderName')} autoComplete="name" />
            <PhoneFields name="leaderPhone" label={t('leaderPhone')} />
            <TextField
              name="leaderEmail"
              type="email"
              label={t('leaderEmail')}
              autoComplete="email"
            />
            <TextField name="programTitle" label={t('programTitle')} optional />
            <Field label={t('teamPhoto')} htmlFor="registration-team-photo" optional>
              <div className="flex flex-wrap items-center gap-4">
                <span className="grid aspect-video w-40 place-items-center overflow-hidden rounded-card bg-surface ring-1 ring-line">
                  {teamPhoto ? (
                    // eslint-disable-next-line @next/next/no-img-element -- 刚上传的图片
                    <img src={teamPhoto.url} alt="" className="size-full object-cover" />
                  ) : (
                    <span className="text-xs text-faint">{t('teamPhotoNone')}</span>
                  )}
                </span>
                <span className="flex flex-col items-start gap-2">
                  <label className="btn btn-sm btn-ghost cursor-pointer">
                    {photoUploading ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    ) : null}
                    {teamPhoto ? t('teamPhotoReplace') : t('teamPhotoUpload')}
                    <input
                      id="registration-team-photo"
                      type="file"
                      accept="image/jpeg,image/png"
                      className="sr-only"
                      disabled={photoUploading}
                      onChange={(event) => {
                        void pickTeamPhoto(event.target.files);
                        event.target.value = '';
                      }}
                    />
                  </label>
                  {teamPhoto && (
                    <button
                      type="button"
                      onClick={() => setTeamPhoto(null)}
                      className="text-xs text-muted underline underline-offset-4 hover:text-accent"
                    >
                      {t('teamPhotoRemove')}
                    </button>
                  )}
                </span>
              </div>
              <p className="mt-2 text-xs text-muted">{t('teamPhotoHint')}</p>
            </Field>
            <Field
              label={t('teamIntro')}
              htmlFor="registration-team-intro"
              optional
              error={errors.teamIntro?.message}
            >
              <textarea
                id="registration-team-intro"
                rows={4}
                maxLength={1000}
                {...form.register('teamIntro')}
                className={inputClass(Boolean(errors.teamIntro))}
              />
              <p className="mt-1 text-xs text-muted">{t('teamIntroHint')}</p>
            </Field>
            {event.allowInvitationLetter && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" {...form.register('needInvitationLetter')} />
                {t('needInvitationLetter')}
              </label>
            )}
          </fieldset>
        )}

        {step === 2 && (
          <fieldset className="space-y-5 card p-5 sm:p-6">
            <legend className="px-1 font-serif text-lg font-bold text-navy">{t('step3')}</legend>
            <Field
              label={t('attachments')}
              optional
              hint={t('attachmentsHint', { max: MAX_FILES })}
            >
              <div>
                <label
                  className={clsx(
                    'btn btn-ghost cursor-pointer',
                    (uploading || files.length >= MAX_FILES) && 'pointer-events-none opacity-50',
                  )}
                >
                  {uploading ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Paperclip className="size-4" aria-hidden="true" />
                  )}
                  {t('addFiles')}
                  <input
                    type="file"
                    multiple
                    accept={ACCEPT}
                    className="sr-only"
                    disabled={uploading || files.length >= MAX_FILES}
                    onChange={(change) => {
                      void addFiles(change.target.files);
                      change.target.value = '';
                    }}
                  />
                </label>
                {files.length > 0 && (
                  <ul className="mt-3 divide-y divide-line border-y border-line text-sm">
                    {files.map((file) => (
                      <li key={file.id} className="flex items-center gap-3 py-2">
                        <FileText className="size-4 shrink-0 text-brass" aria-hidden="true" />
                        <span className="min-w-0 flex-1 truncate">{file.name}</span>
                        <span className="font-num text-xs text-muted">{fileSize(file.size)}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setFiles((current) => current.filter((item) => item.id !== file.id))
                          }
                          aria-label={t('removeFile', { name: file.name })}
                          className="text-muted hover:text-accent"
                        >
                          <X className="size-4" aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </Field>
            <Field
              label={t('remark')}
              optional
              htmlFor="registration-remark"
              error={errors.remark?.message}
            >
              <textarea
                id="registration-remark"
                rows={4}
                {...form.register('remark')}
                className={inputClass(!!errors.remark)}
              />
            </Field>
          </fieldset>
        )}

        {step === 3 && (
          <section className="relative overflow-hidden card">
            <h2 className="p-5 pb-4 font-serif text-lg font-bold text-navy">{t('step4')}</h2>
            <dl className="grid gap-x-6 gap-y-3 px-5 pb-5 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-muted">{t('event')}</dt>
                <dd className="font-semibold">{event.name}</dd>
              </div>
              {division && (
                <div>
                  <dt className="text-muted">{t('division')}</dt>
                  <dd>{division.name}</dd>
                </div>
              )}
              <div>
                <dt className="text-muted">{t('teamName')}</dt>
                <dd>{values.teamName}</dd>
              </div>
              <div>
                <dt className="text-muted">{t('memberCount')}</dt>
                <dd className="font-num">{values.memberCount}</dd>
              </div>
              <div>
                <dt className="text-muted">{t('leaderName')}</dt>
                <dd>
                  {values.leaderName} · {values.leaderPhone.countryCode} {values.leaderPhone.number}
                </dd>
              </div>
              <div>
                <dt className="text-muted">{t('teamPhoto')}</dt>
                <dd>{teamPhoto ? t('teamPhotoDone') : t('teamPhotoNone')}</dd>
              </div>
              <div>
                <dt className="text-muted">{t('attachments')}</dt>
                <dd>{t('fileCount', { count: files.length })}</dd>
              </div>
            </dl>
            {/* 票根撕口：上面是报名信息，下面是服务端报价 */}
            <div aria-hidden="true" className="relative border-t-2 border-dashed border-line">
              <span className="absolute -left-2.5 -top-2.5 size-5 rounded-full border border-line bg-paper" />
              <span className="absolute -right-2.5 -top-2.5 size-5 rounded-full border border-line bg-paper" />
            </div>
            <div className="p-5">
              {quote.isFetching && !quote.data ? (
                <p role="status" className="flex items-center gap-2 text-sm text-muted">
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  {t('quoting')}
                </p>
              ) : quote.isError ? (
                <div className="space-y-3">
                  <Alert tone="error">{errorText(quote.error)}</Alert>
                  <Button
                    variant="outline"
                    loading={quote.isFetching}
                    onClick={() => void quote.refetch()}
                  >
                    {pages('retry')}
                  </Button>
                </div>
              ) : quote.data ? (
                <QuoteLines
                  quote={quote.data}
                  note={
                    quote.data.finalBase
                      ? t(exchangeRates ? 'paymentNote' : 'paymentNoteCny')
                      : t('freeNote')
                  }
                />
              ) : null}
            </div>
          </section>
        )}

        {formError && <Alert tone="error">{formError}</Alert>}

        <div className="flex flex-wrap justify-between gap-3">
          {step > 0 ? (
            <Button
              variant="outline"
              disabled={checkingStep || uploading || photoUploading || form.formState.isSubmitting}
              onClick={() => go(step - 1)}
            >
              {t('back')}
            </Button>
          ) : (
            <span />
          )}
          {step < 3 ? (
            <Button onClick={next} disabled={uploading || photoUploading} loading={checkingStep}>
              {t('next')}
            </Button>
          ) : (
            <Button
              type="submit"
              variant="accent"
              loading={form.formState.isSubmitting}
              disabled={!canSubmit}
            >
              {!entry
                ? t('submit')
                : entry.status === 'REJECTED'
                  ? t('resubmit')
                  : t('saveChanges')}
            </Button>
          )}
        </div>
      </form>
    </FormProvider>
  );
}
