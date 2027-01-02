'use client';
import { IdentitySettings } from './OAuth';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { z } from 'zod';
import { AccountLink } from './AccountLink';
import { useRouter } from '@/i18n/navigation';
import {
  isValidEmail,
  isValidPhone,
  maskEmail,
  maskPhone,
  passwordProblem,
} from '@/lib/account-rules';
import { api, call, type Me } from '@/lib/client';
import { setFlash } from '@/lib/flash';
import { ME_KEY, sendCode, useSession, type CodeScene, type PhoneValue } from '@/lib/session';
import { useSite } from '../providers/AppProviders';
import { Alert, Button, Field, inputClass, Segmented } from '../ui/form';
import { Modal } from '../ui/Modal';
import { applyFieldError, useErrorText } from './errors';
import { CodeField, defaultCallingCode, PasswordField, PhoneFields, TextField } from './fields';
import { VerifiedBadge } from './MeOverview';
import { MePanel, useCurrentUser } from './MeShell';

type Channel = 'SMS' | 'EMAIL';

/** 当前用户在某个渠道上的联系方式（发验证码用） */
function contactOf(me: Me, channel: Channel): { phone?: PhoneValue; email?: string } | null {
  if (channel === 'SMS')
    return me.phone
      ? { phone: { countryCode: me.phone.countryCode, number: me.phone.number } }
      : null;
  return me.email ? { email: me.email.address } : null;
}

function maskedContact(me: Me, channel: Channel): string {
  if (channel === 'SMS')
    return me.phone ? `${me.phone.countryCode} ${maskPhone(me.phone.number)}` : '';
  return me.email ? maskEmail(me.email.address) : '';
}

/** 没有已验证的本人联系方式时，学生可用注册时的监护人手机验证身份。 */
function usesGuardianProof(me: Me) {
  return !!me.username && !me.phone?.verified && !me.email?.verified;
}
function verifiedChannels(me: Me): Channel[] {
  if (usesGuardianProof(me)) return ['SMS'];
  return [
    ...(me.phone?.verified ? (['SMS'] as const) : []),
    ...(me.email?.verified ? (['EMAIL'] as const) : []),
  ];
}

/** 给本人的联系方式发验证码；失败时把提示交给 onError，返回需要等待的秒数 */
function useSendToMe(onError: (message: string) => void) {
  const errorText = useErrorText();
  const me = useCurrentUser();
  return async (channel: Channel, scene: CodeScene): Promise<number | null> => {
    // 监护人号码不传回客户端，服务端按当前学生账号读取。
    const target =
      channel === 'SMS' &&
      usesGuardianProof(me) &&
      (scene === 'VERIFY_OLD' || scene === 'DELETE_ACCOUNT')
        ? {}
        : contactOf(me, channel);
    if (!target) return null;
    try {
      return await sendCode({ channel, scene, ...target });
    } catch (error) {
      onError(errorText(error));
      return error instanceof ApiError ? (error.retryAfter ?? null) : null;
    }
  };
}

export function SecurityPanel() {
  return (
    <div className="space-y-6">
      <PasswordSection />
      <ContactsSection />
      <IdentitySettings />
      <DeletionSection />
    </div>
  );
}

/* ---------------- 修改密码（04 文档 §2.2） ---------------- */

function PasswordSection() {
  const t = useTranslations('me');
  const ta = useTranslations('account');
  const tf = useTranslations('form');
  const me = useCurrentUser();
  const errorText = useErrorText();
  const { passwordMinLength } = useSite().auth;
  const proofChannels = verifiedChannels(me);
  const [channel, setChannel] = useState<Channel>(proofChannels[0] ?? 'SMS');
  const [result, setResult] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const sendToMe = useSendToMe((text) => setResult({ tone: 'error', text }));

  const schema = useMemo(
    () =>
      z
        .object({
          oldPassword: z.string(),
          code: z.string().trim(),
          newPassword: z.string(),
          confirm: z.string(),
        })
        .superRefine((v, ctx) => {
          const issue = (path: string[], message: string) =>
            ctx.addIssue({ code: 'custom', path, message });
          if (me.hasPassword && !v.oldPassword) issue(['oldPassword'], tf('required'));
          if (!me.hasPassword && !/^\d{6}$/.test(v.code)) issue(['code'], tf('invalidCode'));
          const problem = passwordProblem(v.newPassword, passwordMinLength, [
            me.phone?.number,
            me.phone ? `${me.phone.countryCode}${me.phone.number}` : undefined,
            me.email?.address,
          ]);
          if (problem)
            issue(['newPassword'], tf(`password.${problem}`, { min: passwordMinLength }));
          else if (me.hasPassword && v.newPassword === v.oldPassword)
            issue(['newPassword'], tf('password.sameAsOld'));
          if (v.confirm !== v.newPassword) issue(['confirm'], tf('passwordMismatch'));
        }),
    [me, tf, passwordMinLength],
  );
  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues: { oldPassword: '', code: '', newPassword: '', confirm: '' },
  });

  const onSubmit = form.handleSubmit(async (v) => {
    setResult(null);
    try {
      await call(() =>
        api.PUT('/api/v1/me/password', {
          body: me.hasPassword
            ? { oldPassword: v.oldPassword, newPassword: v.newPassword }
            : { verify: { channel, code: v.code }, newPassword: v.newPassword },
        }),
      );
      form.reset();
      setResult({ tone: 'success', text: t('passwordChanged') });
    } catch (error) {
      const message = errorText(error);
      if (!applyFieldError(error, form.setError, message, { VERIFY_CODE_INVALID: 'code' }))
        setResult({ tone: 'error', text: message });
    }
  });

  return (
    <MePanel
      title={t('changePassword')}
      description={me.hasPassword ? undefined : t('setPasswordHint')}
    >
      <FormProvider {...form}>
        <form onSubmit={onSubmit} noValidate className="max-w-md space-y-5">
          {me.hasPassword ? (
            <PasswordField name="oldPassword" label={t('oldPassword')} />
          ) : (
            <>
              {proofChannels.length > 1 && (
                <Segmented
                  label={ta('verifyBy')}
                  value={channel}
                  onChange={setChannel}
                  options={proofChannels.map((value) => ({
                    value,
                    label: ta(value === 'SMS' ? 'byPhone' : 'byEmail'),
                  }))}
                />
              )}
              <CodeField
                onSend={() => sendToMe(channel, 'VERIFY_OLD')}
                hint={t('codeWillBeSent', {
                  target: usesGuardianProof(me) ? ta('guardianPhone') : maskedContact(me, channel),
                })}
              />
            </>
          )}
          <PasswordField
            name="newPassword"
            label={ta('newPassword')}
            autoComplete="new-password"
            hint={tf('passwordRule', { min: passwordMinLength })}
          />
          <PasswordField name="confirm" label={ta('confirmPassword')} autoComplete="new-password" />
          {result && <Alert tone={result.tone}>{result.text}</Alert>}
          <Button type="submit" loading={form.formState.isSubmitting}>
            {t('changePassword')}
          </Button>
        </form>
      </FormProvider>
    </MePanel>
  );
}

/* ---------------- 手机号与邮箱（04 文档 §2.3、§2.4） ---------------- */

function ContactsSection() {
  const t = useTranslations('me');
  const me = useCurrentUser();
  const [verifying, setVerifying] = useState<Channel | null>(null);
  const [changing, setChanging] = useState<Channel | null>(null);
  const rows: { channel: Channel; label: string; value: string | null; verified: boolean }[] = [
    {
      channel: 'SMS',
      label: t('phone'),
      value: me.phone ? maskedContact(me, 'SMS') : null,
      verified: Boolean(me.phone?.verified),
    },
    {
      channel: 'EMAIL',
      label: t('email'),
      value: me.email ? maskedContact(me, 'EMAIL') : null,
      verified: Boolean(me.email?.verified),
    },
  ];

  return (
    <MePanel title={t('contacts')} description={t('contactsIntro')}>
      <ul className="divide-y divide-line">
        {rows.map((row) => (
          <li
            key={row.channel}
            className="flex flex-wrap items-center justify-between gap-3 py-4 first:pt-0 last:pb-0"
          >
            <div>
              <p className="text-sm text-muted">{row.label}</p>
              <p className="mt-1 flex items-center gap-2 font-medium">
                {row.value ?? t('notSet')}
                {row.value && <VerifiedBadge verified={row.verified} />}
              </p>
            </div>
            <div className="flex gap-2">
              {row.value && !row.verified && (
                <Button
                  variant="outline"
                  className="py-1.5"
                  onClick={() => setVerifying(row.channel)}
                >
                  {t('verifyNow')}
                </Button>
              )}
              <Button variant="ghost" className="py-1.5" onClick={() => setChanging(row.channel)}>
                {row.value ? t(row.channel === 'SMS' ? 'changePhone' : 'changeEmail') : t('bind')}
              </Button>
            </div>
          </li>
        ))}
      </ul>
      {verifying && <VerifyContactModal channel={verifying} onClose={() => setVerifying(null)} />}
      {changing && <ChangeContactModal channel={changing} onClose={() => setChanging(null)} />}
    </MePanel>
  );
}

/** 验证自己填写但还没验证的联系方式 */
function VerifyContactModal({ channel, onClose }: { channel: Channel; onClose: () => void }) {
  const t = useTranslations('me');
  const tf = useTranslations('form');
  const me = useCurrentUser();
  const queryClient = useQueryClient();
  const errorText = useErrorText();
  const [error, setError] = useState<string | null>(null);
  const sendToMe = useSendToMe(setError);
  const form = useForm({
    resolver: zodResolver(
      z.object({
        code: z
          .string()
          .trim()
          .regex(/^\d{6}$/, tf('invalidCode')),
      }),
    ),
    defaultValues: { code: '' },
  });

  const onSubmit = form.handleSubmit(async ({ code }) => {
    setError(null);
    try {
      const updated = await call(() =>
        api.POST('/api/v1/me/contacts/verify', { body: { channel, code } }),
      );
      queryClient.setQueryData(ME_KEY, updated);
      onClose();
    } catch (cause) {
      const message = errorText(cause);
      if (!applyFieldError(cause, form.setError, message, { VERIFY_CODE_INVALID: 'code' }))
        setError(message);
    }
  });

  return (
    <Modal
      open
      onOpenChange={(open) => !open && onClose()}
      title={t(channel === 'SMS' ? 'verifyPhoneTitle' : 'verifyEmailTitle')}
      description={t('codeWillBeSent', { target: maskedContact(me, channel) })}
    >
      <FormProvider {...form}>
        <form onSubmit={onSubmit} noValidate className="space-y-5">
          <CodeField onSend={() => sendToMe(channel, 'VERIFY_CONTACT')} />
          {error && <Alert tone="error">{error}</Alert>}
          <Button type="submit" loading={form.formState.isSubmitting} className="w-full">
            {t('verifyNow')}
          </Button>
        </form>
      </FormProvider>
    </Modal>
  );
}

/**
 * 更换手机号或邮箱：先验证原联系方式拿 ticket，再验证新的（脑图“原手机号验证码 / 原绑定邮箱验证码”）。
 * 成功后后端会让所有会话失效，需要重新登录。
 */
function ChangeContactModal({ channel, onClose }: { channel: Channel; onClose: () => void }) {
  const t = useTranslations('me');
  const ta = useTranslations('account');
  const tf = useTranslations('form');
  const locale = useLocale();
  const router = useRouter();
  const me = useCurrentUser();
  const errorText = useErrorText();
  const { signedOut } = useSession();
  const proofOptions = verifiedChannels(me);
  // 优先用同类的原联系方式证明身份；它没验证时改用另一个已验证的
  const [proof, setProof] = useState<Channel | undefined>(
    proofOptions.includes(channel) ? channel : proofOptions[0],
  );
  const [ticket, setTicket] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const sendToMe = useSendToMe(setError);

  const oldForm = useForm({
    resolver: zodResolver(
      z.object({
        code: z
          .string()
          .trim()
          .regex(/^\d{6}$/, tf('invalidCode')),
      }),
    ),
    defaultValues: { code: '' },
  });

  const newSchema = useMemo(
    () =>
      z
        .object({
          phone: z.object({ countryCode: z.string(), number: z.string().trim() }),
          email: z.string().trim(),
          code: z.string().trim(),
        })
        .superRefine((v, ctx) => {
          if (channel === 'SMS' && !isValidPhone(v.phone.countryCode, v.phone.number))
            ctx.addIssue({
              code: 'custom',
              path: ['phone', 'number'],
              message: tf('invalidPhone'),
            });
          if (channel === 'EMAIL' && !isValidEmail(v.email))
            ctx.addIssue({ code: 'custom', path: ['email'], message: tf('invalidEmail') });
          if (!/^\d{6}$/.test(v.code))
            ctx.addIssue({ code: 'custom', path: ['code'], message: tf('invalidCode') });
        }),
    [channel, tf],
  );
  const newForm = useForm({
    resolver: zodResolver(newSchema),
    defaultValues: {
      phone: { countryCode: defaultCallingCode(locale), number: '' },
      email: '',
      code: '',
    },
  });

  const verifyOld = oldForm.handleSubmit(async ({ code }) => {
    if (!proof) return;
    setError(null);
    try {
      const result = await call(() =>
        api.POST('/api/v1/me/verify-old', { body: { channel: proof, code } }),
      );
      setTicket(result.ticket);
    } catch (cause) {
      const message = errorText(cause);
      if (!applyFieldError(cause, oldForm.setError, message, { VERIFY_CODE_INVALID: 'code' }))
        setError(message);
    }
  });

  const sendToNew = async (): Promise<number | null> => {
    setError(null);
    if (!(await newForm.trigger(channel === 'SMS' ? 'phone.number' : 'email'))) return null;
    const values = newForm.getValues();
    try {
      return await sendCode(
        channel === 'SMS'
          ? { channel, scene: 'VERIFY_NEW', phone: values.phone }
          : { channel, scene: 'VERIFY_NEW', email: values.email.trim() },
      );
    } catch (cause) {
      const message = errorText(cause);
      if (
        !applyFieldError(cause, newForm.setError, message, {
          PHONE_TAKEN: 'phone.number',
          EMAIL_TAKEN: 'email',
        })
      )
        setError(message);
      return cause instanceof ApiError ? (cause.retryAfter ?? null) : null;
    }
  };

  const confirmNew = newForm.handleSubmit(async (v) => {
    if (!ticket) return;
    setError(null);
    try {
      if (channel === 'SMS')
        await call(() =>
          api.PUT('/api/v1/me/phone', { body: { ticket, phone: v.phone, code: v.code } }),
        );
      else
        await call(() =>
          api.PUT('/api/v1/me/email', { body: { ticket, email: v.email.trim(), code: v.code } }),
        );
      // 后端已让全部会话失效（04 文档 §2.3 第 4 步），回到登录页
      signedOut();
      setFlash('contactChanged');
      router.replace('/login');
    } catch (cause) {
      const message = errorText(cause);
      const onField = applyFieldError(cause, newForm.setError, message, {
        PHONE_TAKEN: 'phone.number',
        EMAIL_TAKEN: 'email',
        VERIFY_CODE_INVALID: 'code',
      });
      if (!onField) setError(message);
    }
  });

  const title = t(channel === 'SMS' ? 'changePhone' : 'changeEmail');
  if (!proof)
    return (
      <Modal open onOpenChange={(open) => !open && onClose()} title={title}>
        <Alert tone="warning">{t('noVerifiedContact')}</Alert>
      </Modal>
    );

  return (
    <Modal open onOpenChange={(open) => !open && onClose()} title={title}>
      <ol className="mb-5 flex gap-2 text-xs font-semibold">
        <li className={ticket ? 'text-muted' : 'text-navy'}>1. {t('stepVerifyOld')}</li>
        <li aria-hidden="true" className="text-muted">
          →
        </li>
        <li className={ticket ? 'text-navy' : 'text-muted'}>
          2. {t(channel === 'SMS' ? 'stepNewPhone' : 'stepNewEmail')}
        </li>
      </ol>
      {!ticket ? (
        // 两步用不同的 key：否则第二步会沿用第一步“获取验证码”按钮的倒计时
        <FormProvider key="verify-old" {...oldForm}>
          <form onSubmit={verifyOld} noValidate className="space-y-5">
            {proofOptions.length > 1 && (
              <Segmented
                label={ta('verifyBy')}
                value={proof}
                onChange={setProof}
                options={proofOptions.map((value) => ({
                  value,
                  label: ta(value === 'SMS' ? 'byPhone' : 'byEmail'),
                }))}
              />
            )}
            <CodeField
              onSend={() => sendToMe(proof, 'VERIFY_OLD')}
              hint={t('codeWillBeSent', {
                target: usesGuardianProof(me) ? ta('guardianPhone') : maskedContact(me, proof),
              })}
            />
            {error && <Alert tone="error">{error}</Alert>}
            <Button type="submit" loading={oldForm.formState.isSubmitting} className="w-full">
              {tf('next')}
            </Button>
          </form>
        </FormProvider>
      ) : (
        <FormProvider key="verify-new" {...newForm}>
          <form onSubmit={confirmNew} noValidate className="space-y-5">
            {channel === 'SMS' ? (
              <PhoneFields name="phone" label={t('newPhone')} />
            ) : (
              <TextField name="email" type="email" autoComplete="email" label={t('newEmail')} />
            )}
            <CodeField onSend={sendToNew} />
            <Alert tone="info">{t('reloginAfterChange')}</Alert>
            {error && <Alert tone="error">{error}</Alert>}
            <Button type="submit" loading={newForm.formState.isSubmitting} className="w-full">
              {t('confirmChange')}
            </Button>
          </form>
        </FormProvider>
      )}
    </Modal>
  );
}

/* ---------------- 注销账号（04 文档 §3） ---------------- */

function DeletionSection() {
  const t = useTranslations('me');
  const [open, setOpen] = useState(false);
  const state = useQuery({
    queryKey: ['me', 'deletion'],
    queryFn: () => call(() => api.GET('/api/v1/me/deletion')),
  });
  const blockers = state.data?.blockers ?? [];

  return (
    <MePanel title={t('deleteAccount')} description={t('deleteIntro')}>
      {blockers.length > 0 ? (
        <Alert tone="warning">
          <p>{t('deleteBlocked')}</p>
          <ul className="mt-2 list-inside list-disc">
            {blockers.map((item) => (
              <li key={item.refNo}>
                <AccountLink
                  className="underline"
                  href={
                    item.driveOrder
                      ? '/learn/me/drive?tab=orders'
                      : item.type === 'ORDER'
                        ? '/me/orders/' + encodeURIComponent(item.refNo)
                        : '/me/registrations/' + encodeURIComponent(item.refNo)
                  }
                >
                  {t(item.type === 'ORDER' ? 'blockerOrder' : 'blockerRegistration', {
                    no: item.refNo,
                  })}
                </AccountLink>
              </li>
            ))}
          </ul>
        </Alert>
      ) : (
        <Button variant="danger" onClick={() => setOpen(true)} disabled={!state.data}>
          {t('deleteStart')}
        </Button>
      )}
      {open && <DeleteAccountModal onClose={() => setOpen(false)} />}
    </MePanel>
  );
}

function DeleteAccountModal({ onClose }: { onClose: () => void }) {
  const t = useTranslations('me');
  const ta = useTranslations('account');
  const tf = useTranslations('form');
  const format = useFormatter();
  const router = useRouter();
  const me = useCurrentUser();
  const errorText = useErrorText();
  const { signedOut } = useSession();
  const channels = verifiedChannels(me);
  const [channel, setChannel] = useState<Channel | undefined>(channels[0]);
  const [error, setError] = useState<string | null>(null);
  const [scheduledAt, setScheduledAt] = useState<string | null>(null);
  const sendToMe = useSendToMe(setError);
  const form = useForm({
    resolver: zodResolver(
      z.object({
        code: z
          .string()
          .trim()
          .regex(/^\d{6}$/, tf('invalidCode')),
        reason: z
          .string()
          .trim()
          .max(200, tf('length', { min: 0, max: 200 })),
        understood: z.boolean().refine(Boolean, tf('mustAgree')),
      }),
    ),
    defaultValues: { code: '', reason: '', understood: false },
  });

  const onSubmit = form.handleSubmit(async (v) => {
    if (!channel) return;
    setError(null);
    try {
      const result = await call(() =>
        api.POST('/api/v1/me/deletion', {
          body: { channel, code: v.code, reason: v.reason || undefined },
        }),
      );
      setScheduledAt(result.scheduledAt);
    } catch (cause) {
      const message = errorText(cause);
      if (!applyFieldError(cause, form.setError, message, { VERIFY_CODE_INVALID: 'code' }))
        setError(message);
    }
  });

  // 申请成功：后端已让全部会话失效，冷静期内重新登录可以取消
  const finish = () => {
    signedOut();
    setFlash('deletionScheduled');
    router.replace('/login');
  };

  if (scheduledAt)
    return (
      <Modal open dismissible={false} title={t('deleteAccount')}>
        <Alert tone="success" className="mb-5">
          {t('deleteScheduled', {
            date: format.dateTime(new Date(scheduledAt), { dateStyle: 'long' }),
          })}
        </Alert>
        <Button onClick={finish} className="w-full">
          {tf('ok')}
        </Button>
      </Modal>
    );

  return (
    <Modal
      open
      onOpenChange={(open) => !open && onClose()}
      title={t('deleteAccount')}
      description={t('deleteWarning')}
    >
      {!channel ? (
        <Alert tone="warning">{t('noVerifiedContact')}</Alert>
      ) : (
        <FormProvider {...form}>
          <form onSubmit={onSubmit} noValidate className="space-y-5">
            {channels.length > 1 && (
              <Segmented
                label={ta('verifyBy')}
                value={channel}
                onChange={setChannel}
                options={channels.map((value) => ({
                  value,
                  label: ta(value === 'SMS' ? 'byPhone' : 'byEmail'),
                }))}
              />
            )}
            <CodeField
              onSend={() => sendToMe(channel, 'DELETE_ACCOUNT')}
              hint={t('codeWillBeSent', {
                target: usesGuardianProof(me) ? ta('guardianPhone') : maskedContact(me, channel),
              })}
            />
            <Field label={t('deleteReason')} optional htmlFor="delete-reason">
              <textarea
                id="delete-reason"
                rows={3}
                {...form.register('reason')}
                className={inputClass()}
              />
            </Field>
            <div>
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  {...form.register('understood')}
                  className="mt-0.5 size-4 accent-accent"
                />
                {t('deleteUnderstood')}
              </label>
              {form.formState.errors.understood?.message && (
                <p className="mt-1.5 text-sm text-accent">
                  {form.formState.errors.understood.message}
                </p>
              )}
            </div>
            {error && <Alert tone="error">{error}</Alert>}
            <Button
              type="submit"
              variant="accent"
              loading={form.formState.isSubmitting}
              className="w-full"
            >
              {t('deleteConfirm')}
            </Button>
          </form>
        </FormProvider>
      )}
    </Modal>
  );
}
