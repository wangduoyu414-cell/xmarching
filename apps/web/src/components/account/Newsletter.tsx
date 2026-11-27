'use client';
import { useRef, useState, type FormEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { api, call } from '@/lib/client';
import { getCaptchaTicket } from '@/lib/captcha';
import { useErrorText } from './errors';
import { Alert, Button, inputClass } from '../ui/form';
export function Newsletter({
  action,
  token,
}: {
  action?: 'confirm' | 'unsubscribe';
  token?: string;
}) {
  const t = useTranslations('accountTools'),
    locale = useLocale(),
    errorText = useErrorText();
  const [email, setEmail] = useState(''),
    [result, setResult] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    sending = useRef(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError('');
    try {
      if (action) {
        if (!token) throw new Error(t('invalidLink'));
        const route =
          action === 'confirm' ? '/api/v1/newsletter/confirm' : '/api/v1/newsletter/unsubscribe';
        await call(() => api.POST(route, { body: { token } }));
        setResult(t(action === 'confirm' ? 'subscribed' : 'unsubscribed'));
        const url = new URL(location.href);
        url.searchParams.delete('token');
        window.history.replaceState(window.history.state, '', url.pathname + url.search);
      } else {
        const captchaTicket = await getCaptchaTicket('newsletter');
        const answer = await call(() =>
          api.POST('/api/v1/newsletter/subscriptions', {
            body: { email: email.trim(), locale, source: 'website-footer', captchaTicket },
          }),
        );
        setResult(t(answer.status === 'ACTIVE' ? 'subscribed' : 'checkMail'));
      }
    } catch (e) {
      setError(errorText(e));
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  const title = t(
    action === 'unsubscribe'
      ? 'unsubscribe'
      : action === 'confirm'
        ? 'confirmSubscription'
        : 'newsletter',
  );
  return (
    <section className="container-content py-14">
      <div className="mx-auto max-w-lg rounded border border-line bg-card p-6">
        <h1 className="mb-6 font-serif text-2xl text-navy">{title}</h1>
        {result ? (
          <p role="status">{result}</p>
        ) : !token && action ? (
          <Alert>{t('invalidLink')}</Alert>
        ) : (
          <form onSubmit={submit} className="grid gap-4">
            {!action && (
              <label>
                {t('email')}
                <input
                  type="email"
                  required
                  autoComplete="email"
                  maxLength={254}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={inputClass()}
                />
              </label>
            )}
            {error && <Alert>{error}</Alert>}
            <Button type="submit" disabled={busy}>
              {title}
            </Button>
          </form>
        )}
      </div>
    </section>
  );
}
