'use client';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, call } from '@/lib/client';
import { returnTo, safeRedirect } from '@/lib/account-rules';
import { saveRegisterTicket } from '@/lib/flash';
import { sendCode, useSession } from '@/lib/session';
import { Link, useRouter } from '@/i18n/navigation';
import { AppLocale, routing } from '@/i18n/routing';
import { useSite } from '../providers/AppProviders';
import { Alert, Button, inputClass } from '../ui/form';
import { useErrorText } from './errors';
import { MePanel, useCurrentUser } from './MeShell';
import { providers, type Provider } from '@/lib/oauth-providers';
const names: Record<Provider, string> = {
  WECHAT_OPEN: 'WeChat',
  WECHAT_MP: 'WeChat',
  QQ: 'QQ',
  GOOGLE: 'Google',
  APPLE: 'Apple',
};
const stateKey = 'xm_oauth_return';
export function OAuthButtons({ from }: { from: string }) {
  const site = useSite(),
    locale = useLocale(),
    errorText = useErrorText(),
    [loading, busy] = useState(false),
    [error, setError] = useState('');
  const choices = (Object.keys(providers) as Provider[]).filter(
    (p) => p !== 'WECHAT_MP' && site.features[providers[p]],
  );
  async function start(choice: Provider) {
    if (loading) return;
    const p =
      choice === 'WECHAT_OPEN' && /MicroMessenger/i.test(navigator.userAgent)
        ? 'WECHAT_MP'
        : choice;
    busy(true);
    setError('');
    try {
      const redirect = new URL('/en/oauth/' + p, location.origin).href;
      const result = await call(() =>
        api.GET('/api/v1/auth/oauth/{provider}/authorize-url', {
          params: {
            path: { provider: p },
            query: {
              redirect,
              env:
                p === 'WECHAT_MP'
                  ? 'WECHAT'
                  : p === 'WECHAT_OPEN'
                    ? 'PC'
                    : /Mobi/i.test(navigator.userAgent)
                      ? 'MOBILE'
                      : 'PC',
            },
          },
        }),
      );
      sessionStorage.setItem(
        stateKey,
        JSON.stringify({ from: safeRedirect(from), locale, provider: p, state: result.state }),
      );
      location.assign(result.url);
    } catch (e) {
      setError(errorText(e));
      busy(false);
    }
  }
  if (!choices.length) return null;
  return (
    <div className="my-4 flex flex-wrap gap-2">
      {choices.map((p) => (
        <Button key={p} type="button" variant="outline" disabled={loading} onClick={() => start(p)}>
          {names[p]}
        </Button>
      ))}
      {error && <Alert>{error}</Alert>}
    </div>
  );
}
export function OAuthCallback({
  provider,
  code,
  state,
}: {
  provider: string;
  code?: string;
  state?: string;
}) {
  const t = useTranslations('account'),
    ta = useTranslations('accountTools'),
    errorText = useErrorText(),
    router = useRouter(),
    { signedIn } = useSession();
  const [ticket, setTicket] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [channel, choose] = useState<'EMAIL' | 'SMS'>('EMAIL'),
    [email, setEmail] = useState(''),
    [phone, setPhone] = useState(''),
    [calling, setCalling] = useState('+86'),
    [verify, setVerify] = useState(''),
    [sent, setSent] = useState(false);
  const once = useRef(false);
  const [back, setBack] = useState<{ from: string; locale: AppLocale }>({
    from: '/me',
    locale: 'en',
  });
  useEffect(() => {
    if (once.current) return;
    once.current = true;
    async function finish() {
      try {
        const saved = JSON.parse(sessionStorage.getItem(stateKey) ?? 'null');
        if (
          !code ||
          !state ||
          saved?.state !== state ||
          saved.provider !== provider ||
          !Object.hasOwn(providers, provider)
        )
          throw new Error('Invalid callback');
        const destination = {
          from: safeRedirect(saved.from),
          locale: routing.locales.includes(saved.locale) ? saved.locale : 'en',
        };
        setBack(destination);
        sessionStorage.removeItem(stateKey);
        window.history.replaceState(window.history.state, '', location.pathname);
        const answer = await call(() =>
          api.POST('/api/v1/auth/oauth/{provider}/login', {
            params: { path: { provider } },
            body: { code, state },
          }),
        );
        if ('user' in answer) {
          signedIn(answer.user);
          returnTo(destination.from, (path) =>
            router.replace(path, { locale: destination.locale }),
          );
        } else setTicket(answer.bindTicket);
      } catch (e) {
        setError(errorText(e));
      }
    }
    void finish();
  }, [code, state, provider, errorText, router, signedIn]);
  const contact =
    channel === 'EMAIL'
      ? { channel, email: email.trim() }
      : { channel, phone: { countryCode: calling, number: phone } };
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (!sent) {
        await sendCode({ ...contact, scene: 'BIND' });
        setSent(true);
        return;
      }
      const result = await call(() =>
        api.POST('/api/v1/auth/oauth/bind', {
          body: { ...contact, code: verify, bindTicket: ticket },
        }),
      );
      if ('user' in result) {
        signedIn(result.user);
        returnTo(back.from, (path) => router.replace(path, { locale: back.locale }));
      } else {
        saveRegisterTicket({
          ticket: result.registerTicket,
          channel: result.channel,
          targetMasked: result.targetMasked,
          expiresIn: result.expiresIn,
          ...(channel === 'EMAIL'
            ? { email: email.trim() }
            : { phone: { countryCode: calling, number: phone } }),
        });
        router.replace('/register?from=' + encodeURIComponent(back.from), {
          locale: back.locale,
        });
      }
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="container-content py-12">
      <div className="mx-auto max-w-md">
        <h1 className="mb-5 font-serif text-2xl">{t('login')}</h1>
        {error && <Alert tone="error">{error}</Alert>}
        {ticket ? (
          <form className="grid gap-4" onSubmit={submit}>
            <label>
              {ta('verifyContact')}
              <select
                className={inputClass()}
                value={channel}
                disabled={sent}
                onChange={(e) => choose(e.target.value as 'EMAIL' | 'SMS')}
              >
                <option value="EMAIL">{ta('email')}</option>
                <option value="SMS">{ta('phone')}</option>
              </select>
            </label>
            {channel === 'EMAIL' ? (
              <label>
                {ta('email')}
                <input
                  required
                  disabled={sent}
                  type="email"
                  value={email}
                  className={inputClass()}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
            ) : (
              <>
                <label>
                  {ta('callingCode')}
                  <input
                    required
                    disabled={sent}
                    value={calling}
                    className={inputClass()}
                    onChange={(e) => setCalling(e.target.value)}
                  />
                </label>
                <label>
                  {ta('phone')}
                  <input
                    required
                    disabled={sent}
                    value={phone}
                    className={inputClass()}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </label>
              </>
            )}
            {sent && (
              <label>
                {t('code')}
                <input
                  className={inputClass()}
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  required
                  value={verify}
                  onChange={(e) => setVerify(e.target.value)}
                />
              </label>
            )}
            <Button type="submit" disabled={busy}>
              {t(sent ? 'login' : 'sendCode')}
            </Button>
            {sent && (
              <button
                type="button"
                className="text-navy underline"
                disabled={busy}
                onClick={() => {
                  setSent(false);
                  setVerify('');
                }}
              >
                {ta('edit')}
              </button>
            )}
          </form>
        ) : (
          !error && <p>{ta('loading')}</p>
        )}
        {error && (
          <Link
            className="text-navy underline"
            locale={back.locale}
            href={'/login?from=' + encodeURIComponent(back.from)}
          >
            {t('login')}
          </Link>
        )}
      </div>
    </section>
  );
}
export function IdentitySettings() {
  const me = useCurrentUser(),
    t = useTranslations('accountTools'),
    qc = useQueryClient(),
    errorText = useErrorText();
  const [error, setError] = useState(''),
    [selected, choose] = useState(''),
    [busy, setBusy] = useState(false);
  const q = useQuery({
    queryKey: ['identities', me.id],
    queryFn: () => call(() => api.GET('/api/v1/me/identities')),
  });
  if (!q.data?.length && !q.error) return null;
  async function unlink(provider: string) {
    setBusy(true);
    try {
      await call(() =>
        api.DELETE('/api/v1/me/identities/{provider}', { params: { path: { provider } } }),
      );
      choose('');
      setError('');
      await qc.invalidateQueries({ queryKey: ['identities', me.id] });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <MePanel title={t('linkedAccounts')}>
      {(q.error || error) && <Alert>{error || errorText(q.error)}</Alert>}
      {q.data?.map((i) => (
        <div key={i.provider} className="flex items-center gap-4 py-2">
          {names[i.provider as Provider] ?? i.provider}
          <button className="text-navy underline" onClick={() => choose(i.provider)}>
            {t('unlink')}
          </button>
          {selected === i.provider && (
            <>
              <Button disabled={busy} onClick={() => unlink(i.provider)}>
                {t('unlink')}
              </Button>
              <button onClick={() => choose('')}>{t('cancel')}</button>
            </>
          )}
        </div>
      ))}
    </MePanel>
  );
}
