'use client';

import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';
import { api, call, type ConsentKey, type ConsentReq } from '@/lib/client';
import { Link } from '@/i18n/navigation';
import { legalHref } from '@/lib/legal';
import { ME_KEY, useMe, useSession } from '@/lib/session';
import { Alert, Button } from '../ui/form';
import { Modal } from '../ui/Modal';
import { useErrorText } from './errors';

/** 全站提示：注销冷静期横幅、协议更新后的重新同意（04 文档 §3、§5） */
export function AccountNotices() {
  const { me } = useMe();
  if (!me) return null;
  return (
    <>
      {me.status === 'DELETION_PENDING' && (
        <DeletionBanner scheduledAt={me.deletion?.scheduledAt ?? null} />
      )}
      {me.status === 'ACTIVE' && me.pendingConsents.length > 0 && (
        <ConsentGate items={me.pendingConsents} />
      )}
    </>
  );
}

function DeletionBanner({ scheduledAt }: { scheduledAt: string | null }) {
  const t = useTranslations('me');
  const format = useFormatter();
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cancel = async () => {
    setBusy(true);
    setError(null);
    try {
      await call(() => api.POST('/api/v1/me/deletion/cancel'));
      await queryClient.invalidateQueries({ queryKey: ME_KEY });
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="border-b border-amber-300 bg-amber-50">
      <div className="container-content flex flex-col gap-3 py-3 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-start gap-2">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {scheduledAt
            ? t('deletionPending', {
                date: format.dateTime(new Date(scheduledAt), { dateStyle: 'long' }),
              })
            : t('deletionPendingNoDate')}
          {error && <span className="text-accent"> {error}</span>}
        </p>
        <Button variant="outline" onClick={cancel} loading={busy} className="shrink-0 py-1.5">
          {t('cancelDeletion')}
        </Button>
      </div>
    </div>
  );
}

function ConsentGate({ items }: { items: ConsentReq[] }) {
  const t = useTranslations('me');
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const { logout } = useSession();
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const accept = async () => {
    setBusy(true);
    setError(null);
    try {
      await call(() =>
        api.POST('/api/v1/me/consents', {
          body: { items: items.map(({ key, version }) => ({ key: key as ConsentKey, version })) },
        }),
      );
      await queryClient.invalidateQueries({ queryKey: ME_KEY });
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open dismissible={false} title={t('consentTitle')} description={t('consentIntro')}>
      <ul className="mb-5 space-y-2">
        {items.map((item) => (
          <li key={item.key}>
            <Link
              href={legalHref(item.key)}
              target="_blank"
              rel="noreferrer"
              className="font-medium text-navy underline underline-offset-4"
            >
              {item.title}
            </Link>
            <span className="ml-2 text-xs text-muted">v{item.version}</span>
          </li>
        ))}
      </ul>
      <label className="mb-5 flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          checked={agreed}
          onChange={(event) => setAgreed(event.target.checked)}
          className="mt-0.5 size-4 accent-navy"
        />
        {t('consentAgreeCheck')}
      </label>
      {error && (
        <Alert tone="error" className="mb-4">
          {error}
        </Alert>
      )}
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button variant="ghost" onClick={() => void logout()}>
          {t('logoutInstead')}
        </Button>
        <Button onClick={accept} loading={busy} disabled={!agreed}>
          {t('consentAgree')}
        </Button>
      </div>
    </Modal>
  );
}
