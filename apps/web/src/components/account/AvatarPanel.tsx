'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useImageCrop, cropCopy } from '@xmarching/image-editor';
import { useLocale, useTranslations } from 'next-intl';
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
  const locale = useLocale(),
    crop = useImageCrop(locale, 'web');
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

  const adjust = async (source: File | { url: string }) => {
    setError(null);
    const result = await crop.edit(source, { avatar: true });
    if (!result) return;
    const file = result.kind === 'crop' ? result.file : source instanceof File ? source : null;
    if (file) await save(async () => (await uploadFile(file, 'AVATAR')).id);
  };
  return (
    <MePanel title={t('avatar')} description={t('avatarHint')}>
      {crop.dialog}
      <div className="flex flex-wrap items-center gap-5">
        <Avatar me={me} size="lg" />
        <div className="flex flex-wrap gap-3">
          <Button variant="outline" loading={busy} onClick={() => input.current?.click()}>
            {me.avatar ? t('avatarChange') : t('avatarUpload')}
          </Button>
          {me.avatar?.url && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => void adjust({ url: me.avatar!.url! })}
            >
              {cropCopy(locale).title}
            </Button>
          )}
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
            if (file) void adjust(file);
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
