'use client';

import { isImageFile, useImageCrop } from '@xmarching/image-editor';
import { clsx } from 'clsx';
import { FileText, Loader2, Paperclip, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { fileSize } from '@/lib/file-size';
import type { useAccountTask } from '@/lib/session';
import type { RegistrationView } from '@/lib/types';
import { uploadFile } from '@/lib/upload';
import { useErrorText } from '../account/errors';
import { Alert, Button, Field } from '../ui/form';

type Attachment = { id: string; name: string; size: number };
type TeamPhoto = { id: string; url: string };
type Pending = { key: string; file: File; prepared: boolean; error?: string };
const ACCEPT = '.pdf,.jpg,.jpeg,.png,.docx,.xlsx';

export function useRegistrationFiles(
  currentTask: ReturnType<typeof useAccountTask>,
  limit: number,
  entry?: RegistrationView,
) {
  const crop = useImageCrop(useLocale(), 'web');
  const errorText = useErrorText();
  const [files, setFiles] = useState<Attachment[]>(
    () => entry?.attachments.map(({ id, name, size }) => ({ id, name, size })) ?? [],
  );
  const [queue, setQueue] = useState<Pending[]>([]);
  const [overflow, setOverflow] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [teamPhoto, setTeamPhoto] = useState<TeamPhoto | null>(() =>
    entry?.teamPhoto ? { id: entry.teamPhoto.id, url: entry.teamPhoto.url } : null,
  );
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoError, setPhotoError] = useState<string>();
  const preview = useRef<string | null>(null);
  const remaining = Math.max(0, limit - files.length - queue.length);
  const blocked = files.length > limit || !!overflow || queue.length > 0;
  const clearPreview = () => {
    if (preview.current) URL.revokeObjectURL(preview.current);
    preview.current = null;
  };
  useEffect(() => clearPreview, []);

  const run = async (pending: Pending[]) => {
    if (uploading || photoUploading || pending.length + files.length > limit) return;
    let task: ReturnType<typeof currentTask> | undefined;
    setUploading(true);
    let rest = pending;
    try {
      task = currentTask();
      while (rest.length) {
        task.assertCurrent();
        const [item, ...tail] = rest;
        setQueue(rest);
        const file =
          item.prepared || !isImageFile(item.file) ? item.file : await crop.editFile(item.file);
        task.assertCurrent();
        if (file) {
          rest = [{ ...item, file, prepared: true }, ...tail];
          const { id, name, size } = await uploadFile(file, 'REGISTRATION_ATTACHMENT', task);
          task.assertCurrent();
          setFiles((current) => [...current, { id, name, size }]);
        }
        rest = tail;
      }
      setQueue([]);
    } catch (error) {
      if (task && !task.signal.aborted) {
        const [failed, ...tail] = rest;
        setQueue([{ ...failed, error: errorText(error) }, ...tail]);
      }
    } finally {
      setUploading(false);
    }
  };

  const add = (list: FileList | null) => {
    if (!list?.length || queue.length || uploading) return;
    if (list.length > remaining) {
      setOverflow(list.length);
      return;
    }
    setOverflow(0);
    void run(Array.from(list, (file) => ({ key: crypto.randomUUID(), file, prepared: false })));
  };

  const pickTeamPhoto = async (list: FileList | null) => {
    const source = list?.[0];
    if (!source || !isImageFile(source) || photoUploading || uploading) return;
    let task: ReturnType<typeof currentTask> | undefined;
    setPhotoError(undefined);
    setPhotoUploading(true);
    try {
      task = currentTask();
      const file = await crop.editFile(source);
      task.assertCurrent();
      if (!file) return;
      const uploaded = await uploadFile(file, 'REGISTRATION_ATTACHMENT', task);
      task.assertCurrent();
      clearPreview();
      const url = uploaded.url ?? URL.createObjectURL(file);
      if (url.startsWith('blob:')) preview.current = url;
      setTeamPhoto({ id: uploaded.id, url });
    } catch (error) {
      if (task && !task.signal.aborted) setPhotoError(errorText(error));
    } finally {
      setPhotoUploading(false);
    }
  };

  return {
    files,
    uploading,
    blocked,
    limit,
    remaining,
    add,
    queue,
    overflow,
    dialog: crop.dialog,
    photoUploading,
    photoError,
    teamPhoto,
    pickTeamPhoto,
    removeTeamPhoto() {
      clearPreview();
      setPhotoError(undefined);
      setTeamPhoto(null);
    },
    remove(id: string) {
      setOverflow(0);
      setFiles((current) => current.filter((file) => file.id !== id));
    },
    removePending(key: string) {
      setQueue((current) => current.filter((item) => item.key !== key));
    },
    retry() {
      void run(queue.map((item) => ({ ...item, error: undefined })));
    },
    dismiss() {
      setOverflow(0);
    },
  };
}

export function RegistrationFiles({
  uploads,
}: {
  uploads: ReturnType<typeof useRegistrationFiles>;
}) {
  const t = useTranslations('registration');
  const pages = useTranslations('pages');
  const confirm = useTranslations('confirm');
  const { uploading, files, limit, remaining, queue, overflow } = uploads;
  const disabled = uploading || !!queue.length || !remaining;
  return (
    <Field
      label={t('attachments')}
      htmlFor="registration-files"
      optional
      hint={t('attachmentsHint', { max: limit })}
    >
      <div className="flex flex-wrap items-center gap-3">
        <label
          className={clsx(
            'btn btn-ghost cursor-pointer focus-within:ring-2 focus-within:ring-navy',
            disabled && 'pointer-events-none opacity-50',
          )}
        >
          {uploading ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Paperclip className="size-4" aria-hidden="true" />
          )}
          {t('addFiles')} · {files.length}/{limit}
          <input
            id="registration-files"
            type="file"
            multiple
            accept={ACCEPT}
            className="sr-only"
            disabled={disabled}
            onChange={(change) => {
              uploads.add(change.target.files);
              change.target.value = '';
            }}
          />
        </label>
        <span role="status" className="text-sm text-muted">
          {t('filesRemaining', { remaining })}
        </span>
      </div>
      {overflow > 0 && (
        <Alert tone="error" className="mt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {t('filesTooMany', { count: overflow, remaining })}
            <Button variant="ghost" onClick={uploads.dismiss}>
              {confirm('cancel')}
            </Button>
          </div>
        </Alert>
      )}
      {queue.length > 0 && (
        <div className="mt-3 border-l-2 border-brass bg-surface p-3">
          <ul className="divide-y divide-line text-sm" aria-live="polite">
            {queue.map(({ key, file, error }, index) => (
              <li key={key} className="flex items-center gap-3 py-2">
                {uploading && index === 0 && (
                  <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden="true" />
                )}
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  {file.name}
                  {error ? (
                    <span role="alert" className="block text-accent">
                      {error}
                    </span>
                  ) : (
                    (!uploading || index > 0) && (
                      <span className="block text-xs text-muted">{t('uploadQueued')}</span>
                    )
                  )}
                </span>
                {!uploading && (
                  <button
                    type="button"
                    aria-label={t('removeFile', { name: file.name })}
                    className="grid size-11 shrink-0 place-items-center text-muted hover:text-accent"
                    onClick={() => uploads.removePending(key)}
                  >
                    <X className="size-4" aria-hidden="true" />
                  </button>
                )}
              </li>
            ))}
          </ul>
          {!uploading && (
            <Button variant="outline" onClick={uploads.retry}>
              {pages('retry')}
            </Button>
          )}
        </div>
      )}
      {files.length > 0 && (
        <ul className="mt-3 divide-y divide-line border-y border-line text-sm">
          {files.map((file) => (
            <li key={file.id} className="flex items-center gap-3 py-2">
              <FileText className="size-4 shrink-0 text-brass" aria-hidden="true" />
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{file.name}</span>
              <span className="font-num text-xs text-muted">{fileSize(file.size)}</span>
              <button
                type="button"
                disabled={uploading}
                onClick={() => uploads.remove(file.id)}
                aria-label={t('removeFile', { name: file.name })}
                className="grid size-11 shrink-0 place-items-center text-muted hover:text-accent"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Field>
  );
}
