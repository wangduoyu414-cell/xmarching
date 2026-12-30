'use client';

import { IntakeNotice, useIntake } from '../IntakeNotice';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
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
  validUsername,
  teamInviteCode,
  registrationMode,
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
import { zonedTime } from '@/lib/format';
import { registrationCodeKey } from '@/lib/registration-verification';
import { sendCode, useCountries, useSession, type PhoneValue } from '@/lib/session';
import { useSite } from '../providers/AppProviders';
import { Alert, Button, Field, inputClass, Segmented } from '../ui/form';
import { applyFieldError, useErrorText } from './errors';
import { CodeField, defaultCallingCode, PasswordField, PhoneFields, TextField } from './fields';

// 学堂使用独立 Next 应用，登录后需整页跳转。
const LEARN_HOME = '/learn';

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
  username: string;
  guardianChosen: boolean;
  guardianPhone: PhoneValue;
  guardianAgree: boolean;
}

/** 成年人沿用完整注册；学生按服务端门槛走家长短信或本人联系方式。 */
export function RegisterForm({ from }: { from: string }) {
  const t = useTranslations('account');
  const intake = useIntake({ kind: 'registration' });
  const tf = useTranslations('form');
  const pages = useTranslations('pages');
  const locale = useLocale();
  const router = useRouter();
  const site = useSite();
  const countries = useCountries();
  const errorText = useErrorText();
  const { signedIn } = useSession();
  const [formError, setFormError] = useState<string | null>(null);
  const [today] = useState(() => businessToday());
  const { minorAgeThreshold, minorPolicy, passwordMinLength, studentRegistrationEnabled } =
    site.auth;
  const invitationCode = teamInviteCode(from);
  const invitation = useQuery({
    queryKey: ['register-invite', invitationCode],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/invites/{idOrCode}', { params: { path: { idOrCode: invitationCode! } } }),
      ),
    enabled: Boolean(invitationCode),
    retry: false,
    refetchOnWindowFocus: 'always',
  });
  const [joinPending, setJoinPending] = useState(false);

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
          realName: z.string().trim(),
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
          occupation: z.string().trim(),
          country: z.string(),
          region: z
            .string()
            .trim()
            .max(100, tf('length', { min: 0, max: 100 })),
          password: z.string(),
          confirm: z.string(),
          agree: z.boolean(),
          username: z.string().trim(),
          guardianChosen: z.boolean(),
          guardianPhone: z.object({ countryCode: z.string(), number: z.string().trim() }),
          guardianAgree: z.boolean(),
        })
        .superRefine((v, ctx) => {
          const issue = (path: (string | number)[], message: string) =>
            ctx.addIssue({ code: 'custom', path, message });
          const age = ageOn(v.birthDate, today);
          const mode = registrationMode(
            age,
            minorAgeThreshold,
            studentRegistrationEnabled,
            v.guardianChosen,
          );
          const verification = ticket?.channel ?? v.verifyChannel;
          if (mode.student) {
            if (!validUsername(v.username)) issue(['username'], t('usernameRule'));
          } else {
            if (v.realName.length < 2 || v.realName.length > 50)
              issue(['realName'], tf('length', { min: 2, max: 50 }));
            if (!v.occupation || v.occupation.length > 50)
              issue(['occupation'], tf('length', { min: 1, max: 50 }));
          }
          if (
            !mode.guardian &&
            (!mode.student || verification === 'SMS') &&
            !isValidPhone(v.phone.countryCode, v.phone.number)
          )
            issue(['phone', 'number'], tf('invalidPhone'));
          if (
            !mode.guardian &&
            (!mode.student || verification === 'EMAIL') &&
            !isValidEmail(v.email)
          )
            issue(['email'], tf('invalidEmail'));
          if ((!ticket || mode.guardian) && !/^\d{6}$/.test(v.code))
            issue(['code'], tf('invalidCode'));
          if (!isValidBirthDate(v.birthDate, today)) issue(['birthDate'], tf('invalidBirthDate'));
          const problem = passwordProblem(v.password, passwordMinLength, [
            v.phone.number,
            `${v.phone.countryCode}${v.phone.number}`,
            v.email,
          ]);
          if (problem) issue(['password'], tf(`password.${problem}`, { min: passwordMinLength }));
          if (v.confirm !== v.password) issue(['confirm'], tf('passwordMismatch'));
          if (!v.agree) issue(['agree'], tf('mustAgree'));
          if (mode.guardian) {
            if (!isValidPhone(v.guardianPhone.countryCode, v.guardianPhone.number))
              issue(['guardianPhone', 'number'], tf('invalidPhone'));
            if (!v.guardianAgree) issue(['guardianAgree'], tf('mustAgree'));
          }
        }),
    [tf, t, ticket, today, passwordMinLength, minorAgeThreshold, studentRegistrationEnabled],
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
      username: '',
      guardianChosen: false,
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

  const [verifyChannel, birthDate, guardianChosen] = useWatch({
    control: form.control,
    name: ['verifyChannel', 'birthDate', 'guardianChosen'],
  });
  const age = ageOn(birthDate, today);
  const { student, guardianRequired, guardian } = registrationMode(
    age,
    minorAgeThreshold,
    studentRegistrationEnabled,
    guardianChosen,
  );
  const blocked = age !== null && age < minorAgeThreshold && minorPolicy === 'BLOCK';
  const channel = guardian ? 'SMS' : (ticket?.channel ?? verifyChannel);
  const ticketUsed = !guardian && ticket;
  const [username, guardianPhone, phone, email] = useWatch({
    control: form.control,
    name: ['username', 'guardianPhone', 'phone', 'email'],
  });
  // 只有当前收件人和用途的验证码有效，改号码也应能立即申请新码。
  const codeKey = registrationCodeKey({ guardian, username, guardianPhone, phone, email, channel });
  useEffect(() => {
    form.setValue('code', '');
    form.clearErrors('code');
    form.setValue('guardianAgree', false);
  }, [codeKey, form]);
  const inviteBlocked = Boolean(student && invitationCode && !invitation.data?.available);
  const send = async (): Promise<number | null> => {
    setFormError(null);
    if (
      !(await form.trigger(
        guardian
          ? ['username', 'guardianPhone.number']
          : channel === 'SMS'
            ? 'phone.number'
            : 'email',
      ))
    )
      return null;
    const values = form.getValues();
    try {
      return await sendCode(
        guardian
          ? {
              channel: 'SMS',
              scene: 'GUARDIAN_REGISTER',
              username: values.username.trim(),
              phone: values.guardianPhone,
            }
          : channel === 'SMS'
            ? { channel, scene: 'REGISTER', phone: values.phone }
            : { channel, scene: 'REGISTER', email: values.email.trim() },
      );
    } catch (error) {
      setFormError(errorText(error));
      return error instanceof ApiError ? (error.retryAfter ?? null) : null;
    }
  };

  const onSubmit = form.handleSubmit(async (v) => {
    if (intake.block) return;
    setFormError(null);
    const common = {
      nickname: v.nickname,
      birthDate: v.birthDate,
      password: v.password,
      consents: site.registrationConsents.map(({ key, version }) => ({
        key: key as ConsentKey,
        version,
      })),
      ...(ticketUsed
        ? { registerTicket: ticketUsed.ticket }
        : { verify: { channel, code: v.code } }),
    };
    try {
      if (blocked || (guardian && !site.guardianConsent)) return;
      if (student) {
        if (inviteBlocked) {
          setFormError(t('inviteUnavailable'));
          return;
        }
        const result = await call(() =>
          api.POST('/api/v1/auth/register-student', {
            body: {
              ...common,
              username: v.username,
              inviteCode: invitationCode,
              ...(guardian
                ? {
                    guardian: {
                      phone: v.guardianPhone,
                      consentVersion: site.guardianConsent!.version,
                    },
                  }
                : channel === 'SMS'
                  ? { phone: v.phone }
                  : { email: v.email }),
            },
          }),
        );
        clearRegisterTicket();
        signedIn(result.user);
        if (result.joinStatus === 'PENDING') {
          setJoinPending(true);
          return;
        }
        returnTo(result.joinStatus === 'CONFIRMED' ? LEARN_HOME : from, router.replace);
      } else {
        const result = await call(() =>
          api.POST('/api/v1/auth/register', {
            body: {
              ...common,
              realName: v.realName,
              phone: v.phone,
              email: v.email,
              occupation: v.occupation,
              country: v.country || undefined,
              region: v.region || undefined,
            },
          }),
        );
        clearRegisterTicket();
        signedIn(result.user);
        returnTo(from, router.replace);
      }
    } catch (error) {
      if (invitationCode && error instanceof ApiError && error.code === 'INVITE_UNAVAILABLE') {
        void invitation.refetch();
        setFormError(t('inviteUnavailable'));
        return;
      }
      const message = errorText(error);
      // registerTicket 过期或已用过：清掉，让用户改用验证码
      if (ticketUsed && error instanceof ApiError && error.code === 'VERIFY_CODE_INVALID') {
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
          USERNAME_TAKEN: 'username',
          EMAIL_TAKEN: 'email',
          VERIFY_CODE_INVALID: 'code',
          MINOR_CONSENT_REQUIRED: 'guardianAgree',
        },
        {
          'guardian.phone.countryCode': 'guardianPhone.countryCode',
          'guardian.phone.number': 'guardianPhone.number',
          'verify.code': 'code',
        },
      );
      if (!onField || (error instanceof ApiError && error.code === 'VALIDATION_FAILED'))
        setFormError(message);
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
  if (intake.block || !published)
    return (
      <div className="space-y-4">
        {intake.block ? (
          <IntakeNotice state={intake} />
        ) : (
          <Alert tone="warning">{t('termsUnavailable')}</Alert>
        )}
        <Link href={'/login?from=' + encodeURIComponent(from)} className="btn btn-ghost">
          {t('login')}
        </Link>
      </div>
    );
  if (joinPending)
    return (
      <div className="space-y-5">
        <Alert tone="success">{t('joinPending')}</Alert>
        <a className="btn btn-flag" href={LEARN_HOME}>
          {t('enterAcademy')}
        </a>
      </div>
    );
  const codeField = (
    <CodeField
      key={codeKey}
      sendDisabled={inviteBlocked || (guardian && !site.guardianConsent)}
      onSend={send}
      hint={guardian ? undefined : t('codeHint', { channel })}
    />
  );
  const agreeError = form.formState.errors.agree?.message;
  const guardianAgreeError = form.formState.errors.guardianAgree?.message;

  return (
    <FormProvider {...form}>
      <form onSubmit={onSubmit} noValidate className="space-y-8">
        {invitationCode && (
          <div className="space-y-2 [overflow-wrap:anywhere]" aria-live="polite">
            {invitation.isPending ? (
              <p className="text-sm text-muted">{pages('loading')}</p>
            ) : invitation.isError ? (
              <>
                <Alert tone="error">
                  {invitation.error instanceof ApiError && invitation.error.status === 404
                    ? t('inviteUnavailable')
                    : errorText(invitation.error)}
                </Alert>
                <Button
                  variant="outline"
                  loading={invitation.isFetching}
                  onClick={() => void invitation.refetch()}
                >
                  {pages('retry')}
                </Button>
              </>
            ) : invitation.data?.available ? (
              <Alert tone="success">
                <strong>
                  {t(invitation.data.requiresApproval ? 'registerForTeam' : 'joinTeamDirect', {
                    team: invitation.data.teamName,
                  })}
                </strong>
                <p className="mt-1">
                  {t('inviteDeadline', {
                    time: zonedTime(invitation.data.expiresAt, locale),
                  })}
                </p>
              </Alert>
            ) : (
              <Alert tone="error">{t('inviteUnavailable')}</Alert>
            )}
          </div>
        )}
        <fieldset className="grid min-w-0 gap-5 sm:grid-cols-2">
          <legend className="mb-4 text-sm font-semibold uppercase tracking-wider text-muted">
            {t('stepProfile')}
          </legend>
          <TextField
            name="birthDate"
            type="date"
            label={t('birthDate')}
            autoComplete="bday"
            max={today}
          />
          <TextField name="nickname" label={t('nickname')} autoComplete="nickname" />
          {student && (
            <TextField
              name="username"
              label={t('username')}
              hint={t('usernameRule')}
              autoComplete="username"
            />
          )}
        </fieldset>
        {blocked && <Alert tone="error">{t('minorBlocked', { age: minorAgeThreshold })}</Alert>}
        {student && !guardianRequired && !blocked && (
          <Segmented
            label={t('verifyBy')}
            value={guardianChosen ? 'guardian' : 'self'}
            options={[
              { value: 'self', label: t('selfContact') },
              { value: 'guardian', label: t('guardianPhone') },
            ]}
            onChange={(value) => {
              form.setValue('guardianChosen', value === 'guardian');
              form.setValue('code', '');
              form.clearErrors();
            }}
          />
        )}
        {!blocked && !guardian && (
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
                    form.setValue('code', '');
                    form.clearErrors('code');
                  }}
                  options={[
                    { value: 'SMS', label: t('byPhone') },
                    { value: 'EMAIL', label: t('byEmail') },
                  ]}
                />
              </Field>
            )}
            {(!student || channel === 'SMS') && (
              <PhoneFields name="phone" label={t('phone')} disabled={ticket?.channel === 'SMS'} />
            )}
            {!ticket && channel === 'SMS' && codeField}
            {(!student || channel === 'EMAIL') && (
              <TextField
                name="email"
                type="email"
                autoComplete="email"
                label={t('email')}
                disabled={ticket?.channel === 'EMAIL'}
              />
            )}
            {!ticket && channel === 'EMAIL' && codeField}
            {!student && <p className="text-xs text-muted">{t('contactsHint')}</p>}
          </fieldset>
        )}

        {!student && (
          <fieldset className="grid gap-5 sm:grid-cols-2">
            <TextField
              name="realName"
              label={t('realName')}
              autoComplete="name"
              hint={t('realNameHint')}
            />
            <TextField
              name="occupation"
              label={t('occupation')}
              autoComplete="organization-title"
            />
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
        )}

        {guardian && !blocked && (
          <fieldset className="min-w-0 space-y-5 rounded-md border border-amber-300 bg-amber-50/60 p-3 sm:p-5">
            <legend className="px-1 text-sm font-semibold text-amber-900">{t('minorTitle')}</legend>
            <p className="text-sm text-amber-900">{t('guardianSmsHint')}</p>
            <p className="text-sm text-amber-900">{t('guardianScope')}</p>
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
                <p role="alert" className="mt-1.5 text-sm text-accent">
                  {guardianAgreeError}
                </p>
              )}
            </div>
            {codeField}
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
          {agreeError && (
            <p role="alert" className="mt-1.5 text-sm text-accent">
              {agreeError}
            </p>
          )}
        </div>

        {formError && <Alert tone="error">{formError}</Alert>}
        <Button
          type="submit"
          loading={form.formState.isSubmitting}
          disabled={blocked || (guardian && !site.guardianConsent) || inviteBlocked}
          className="w-full py-3 text-base"
        >
          {t(guardian ? 'guardianSubmit' : 'registerSubmit')}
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
