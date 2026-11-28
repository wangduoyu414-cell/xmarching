import { DeleteOutlined, EditOutlined, LoadingOutlined, UploadOutlined } from '@ant-design/icons';
import { cropCopy, useImageCrop, type CropOptions } from '@xmarching/image-editor';
import { App, Button, Image, Space, Typography } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { call, client } from '../api';
import { useApiErrorHandler } from '../errors';
import { useI18n } from '../i18n';
import { uploadFile, UploadError } from './content';

export interface ImageValue {
  id: string;
  url: string | null;
}
export type ImagePurpose = 'CONTENT_IMAGE' | 'BANNER_IMAGE' | 'QR_CODE' | 'YEARBOOK_COVER';
export const imageAccept = (purpose: ImagePurpose) =>
  'image/jpeg,image/png,image/webp' + (purpose === 'CONTENT_IMAGE' ? ',image/gif' : '');
export const existingSource = (v: ImageValue) => ({
  url:
    v.url ||
    (async () =>
      (
        await call(() =>
          client.GET('/api/admin/v1/files/{id}/url', { params: { path: { id: v.id } } }),
        )
      ).url),
});

export function ImageUpload({
  value,
  onChange,
  hint,
  purpose = 'CONTENT_IMAGE',
  onBusy,
  options,
}: {
  value?: ImageValue | null;
  onChange?: (value: ImageValue | null) => void;
  hint?: string;
  purpose?: ImagePurpose;
  onBusy?: (busy: boolean) => void;
  options?: CropOptions;
}) {
  const { t, locale } = useI18n();
  const crop = useImageCrop(locale, 'admin');
  const { message } = App.useApp(),
    handleError = useApiErrorHandler();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const latest = useRef(onChange);
  useEffect(() => {
    latest.current = onChange;
    return () => {
      latest.current = undefined;
    };
  }, [onChange]);

  const adjust = async (source: File | ImageValue) => {
    setUploading(true);
    onBusy?.(true);
    try {
      const result = await crop.edit(source instanceof File ? source : existingSource(source), {
        ...options,
        qr: purpose === 'QR_CODE',
      });
      if (!result) return;
      const file = result.kind === 'crop' ? result.file : source instanceof File ? source : null;
      if (!file) return;
      const uploaded = await uploadFile(file, purpose);
      latest.current?.({ id: uploaded.id, url: uploaded.url });
    } catch (error) {
      if (error instanceof UploadError) message.error(t('upload.failed'));
      else handleError(error);
    } finally {
      setUploading(false);
      onBusy?.(false);
    }
  };
  return (
    <div>
      {crop.dialog}
      {value?.url && (
        <Image
          src={value.url}
          alt=""
          width="100%"
          style={{
            maxHeight: 190,
            objectFit: 'contain',
            borderRadius: 6,
            marginBottom: 8,
            background: '#f4f6f7',
          }}
        />
      )}
      <Space wrap>
        <Button
          icon={uploading ? <LoadingOutlined /> : <UploadOutlined />}
          disabled={uploading}
          onClick={() => input.current?.click()}
        >
          {value ? t('upload.replace') : t('upload.image')}
        </Button>
        {value && (
          <>
            <Button icon={<EditOutlined />} disabled={uploading} onClick={() => void adjust(value)}>
              {cropCopy(locale).title}
            </Button>
            <Button icon={<DeleteOutlined />} disabled={uploading} onClick={() => onChange?.(null)}>
              {t('upload.remove')}
            </Button>
          </>
        )}
      </Space>
      {hint && (
        <Typography.Paragraph type="secondary" style={{ margin: '6px 0 0', fontSize: 12 }}>
          {hint}
        </Typography.Paragraph>
      )}
      <input
        ref={input}
        type="file"
        accept={imageAccept(purpose)}
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void adjust(f);
        }}
      />
    </div>
  );
}
