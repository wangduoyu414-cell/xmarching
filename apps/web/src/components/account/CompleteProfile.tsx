'use client';

import { useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api, call } from '@/lib/client';
import { ME_KEY } from '@/lib/session';
import { Modal } from '../ui/Modal';
import { Alert, Button, Field, inputClass } from '../ui/form';
import { useErrorText } from './errors';

/** 保留页面上的报名数据或选定的支付方式。补齐真实姓名后仅重试原动作。 */
export function useCompleteProfile() {
  const cache = useQueryClient();
  const t = useTranslations('account');
  const tf = useTranslations('form');
  const message = useErrorText();
  const [resume, setResume] = useState<(() => void) | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = (cause: unknown, retry: () => void) => {
    if (!(cause instanceof ApiError) || cause.code !== 'PROFILE_INCOMPLETE') return false;
    setError('');
    setResume(() => retry);
    return true;
  };
  const dialog = (
    <Modal
      open={!!resume}
      title={t('completeName')}
      description={t('realNameHint')}
      dismissible={!busy}
      onOpenChange={() => setResume(null)}
    >
      <form
        className="space-y-4"
        onSubmit={async (event) => {
          event.preventDefault();
          event.stopPropagation();
          if (busy || !resume) return;
          const realName = String(new FormData(event.currentTarget).get('realName') ?? '').trim();
          if (realName.length < 2 || realName.length > 50) {
            setError(tf('length', { min: 2, max: 50 }));
            return;
          }
          setBusy(true);
          try {
            const updated = await call(() => api.PATCH('/api/v1/me', { body: { realName } }));
            cache.setQueryData(ME_KEY, updated);
            setResume(null);
            resume();
          } catch (cause) {
            setError(message(cause));
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label={t('realName')} htmlFor="complete-real-name">
          <input
            className={inputClass()}
            id="complete-real-name"
            name="realName"
            autoComplete="name"
            maxLength={50}
            required
          />
        </Field>
        {error && <Alert tone="error">{error}</Alert>}
        <Button type="submit" loading={busy}>
          {t('saveContinue')}
        </Button>
      </form>
    </Modal>
  );
  return { request, dialog };
}
