'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { api, call } from '@/lib/client';
import { ME_KEY } from '@/lib/session';
import { uploadFile } from '@/lib/upload';
import { Alert, Button } from '../ui/form';
import { useErrorText } from './errors';
import { MePanel, useCurrentUser } from './MeShell';
import { Avatar } from './UserMenu';

/** 头像：上传后立即保存（PATCH /me 的 avatarFileId），也可以移除恢复默认 */
export function AvatarPanel() {
  const t = useTranslations('me');
  const me = useCurrentUser();
  const queryClient = useQueryClient();
  const errorText = useErrorText();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (getFileId: () => Promise<string | null>) => {
    setBusy(true);
    setError(null);
    try {
      const avatarFileId = await getFileId();
      const updated = await call(() => api.PATCH('/api/v1/me', { body: { avatarFileId } }));
      queryClient.setQueryData(ME_KEY, updated);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <MePanel title={t('avatar')} description={t('avatarHint')}>
      <div className="flex flex-wrap items-center gap-5">
        <Avatar me={me} size="lg" />
        <div className="flex flex-wrap gap-3">
          <Button variant="outline" loading={busy} onClick={() => input.current?.click()}>
            {me.avatar ? t('avatarChange') : t('avatarUpload')}
          </Button>
          {me.avatar && (
            <Button variant="ghost" disabled={busy} onClick={() => void save(async () => null)}>
              {t('avatarRemove')}
            </Button>
          )}
        </div>
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          aria-label={t('avatarUpload')}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void save(async () => (await uploadFile(file, 'AVATAR')).id);
          }}
        />
      </div>
      {error && (
        <Alert tone="error" className="mt-4">
          {error}
        </Alert>
      )}
    </MePanel>
  );
}
