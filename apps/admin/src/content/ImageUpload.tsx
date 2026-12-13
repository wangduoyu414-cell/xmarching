import {
  CaretRightOutlined,
  DeleteOutlined,
  EditOutlined,
  LoadingOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { cropCopy, useImageCrop, type CropOptions } from '@xmarching/image-editor';
import { articleFit } from '@xmarching/image-editor/article-fit';
import { App, Button, Image, Space, Typography } from 'antd';
import { useLayoutEffect, useRef, useState } from 'react';
import { call, client } from '../api';
import { useApiErrorHandler } from '../errors';
import { useI18n } from '../i18n';
import { uploadFile, UploadError } from './content';
import { cropOptions, imagePlacement, type ImagePlacement } from './imagePlacement';

export interface ImageValue {
  id: string;
  url: string | null;
}
/** A pending upload follows the current field callback, and loses it on unmount. */
export function useImageChange(onChange?: (value: ImageValue | null) => void) {
  const latest = useRef(onChange);
  useLayoutEffect(() => {
    latest.current = onChange;
    return () => {
      latest.current = undefined;
    };
  }, [onChange]);
  return latest;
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

/** Cancel keeps the field untouched. Cropping always uploads a separate file. */
export async function chooseImage(
  edit: ReturnType<typeof useImageCrop>['edit'],
  source: File | ImageValue,
  purpose: ImagePurpose,
  placement?: ImagePlacement,
  options?: CropOptions,
) {
  const result = await edit(source instanceof File ? source : existingSource(source), {
    ...cropOptions(placement, options),
    qr: purpose === 'QR_CODE',
  });
  if (!result) return;
  const selected = result.kind === 'crop' ? result.file : source;
  if (!(selected instanceof File)) return selected;
  const { id, url } = await uploadFile(selected, purpose);
  return { id, url };
}

interface PreviewProps {
  value?: ImageValue | null;
  placement: ImagePlacement;
  savedId?: string | null;
  language?: string;
}

export function PlacementPreview({ value, placement, savedId, language }: PreviewProps) {
  const { pick } = useI18n();
  const [failedUrl, setFailedUrl] = useState<string>();
  const { frames, hint } = imagePlacement(placement);
  const src = value?.url && value.url !== failedUrl ? value.url : null;
  const changed = savedId !== undefined && savedId !== (value?.id ?? null);
  return (
    <div className="placement-preview" data-placement={placement}>
      <div className="placement-frames">
        {frames.map(({ label, aspect, fit, background, overlay }) => (
          <figure key={label[1]}>
            <figcaption>
              {pick(label)}
              {language && ' · ' + language}
            </figcaption>
            {src && (
              <div
                className="placement-frame"
                data-overlay={overlay}
                style={{ aspectRatio: aspect, backgroundColor: background }}
              >
                <Image
                  src={src}
                  alt={pick(label)}
                  width="100%"
                  height="100%"
                  style={{ objectFit: fit }}
                  onLoad={({ currentTarget: photo }) => {
                    if (placement === 'article')
                      photo.style.objectFit = articleFit(photo.naturalWidth, photo.naturalHeight);
                  }}
                  onError={() => setFailedUrl(src)}
                />
                {overlay === 'play' && <CaretRightOutlined aria-hidden />}
              </div>
            )}
          </figure>
        ))}
      </div>
      <div>{pick(hint)}</div>
      <div role="status">
        {changed && (
          <strong>
            {value
              ? pick(['已选新图，待保存。', 'New image selected. Save to keep it.'])
              : pick(['已移除，待保存。', 'Image removed. Save to keep the change.'])}
            {!language &&
              pick(['此处修改适用于所有语言。', ' This change applies to all languages.'])}
          </strong>
        )}
        {value && !src && pick(['图片暂时无法预览。', 'Image preview unavailable.'])}
      </div>
    </div>
  );
}

export function ImageUpload({
  value,
  onChange,
  hint,
  purpose = 'CONTENT_IMAGE',
  onBusy,
  options,
  placement,
  savedId,
  language,
  onRemove,
}: {
  onChange?: (value: ImageValue | null) => void;
  onRemove?: () => void;
  hint?: string;
  purpose?: ImagePurpose;
  onBusy?: (busy: boolean) => void;
  options?: CropOptions;
} & Partial<PreviewProps>) {
  const { t, locale } = useI18n();
  const crop = useImageCrop(locale, 'admin');
  const { message } = App.useApp(),
    handleError = useApiErrorHandler();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const latest = useImageChange(onChange);

  const adjust = async (source: File | ImageValue) => {
    setUploading(true);
    onBusy?.(true);
    try {
      const selected = await chooseImage(crop.edit, source, purpose, placement, options);
      if (selected && selected !== source) latest.current?.(selected);
    } catch (error) {
      if (!latest.current) return;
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
      {placement ? (
        <PlacementPreview
          value={value}
          placement={placement}
          savedId={savedId}
          language={language}
        />
      ) : (
        value?.url && (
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
        )
      )}
      <Space wrap>
        <Button
          icon={uploading ? <LoadingOutlined /> : <UploadOutlined />}
          disabled={uploading || undefined}
          onClick={() => input.current?.click()}
        >
          {value ? t('upload.replace') : t('upload.image')}
        </Button>
        {value && (
          <Button
            icon={<EditOutlined />}
            disabled={uploading || undefined}
            onClick={() => void adjust(value)}
          >
            {cropCopy(locale).title}
          </Button>
        )}
        {(value || onRemove) && (
          <Button
            icon={<DeleteOutlined />}
            disabled={uploading || undefined}
            onClick={onRemove ?? (() => onChange?.(null))}
          >
            {t('upload.remove')}
          </Button>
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
