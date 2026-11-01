import { DeleteOutlined, LoadingOutlined, UploadOutlined } from '@ant-design/icons';
import { App, Button, Image, Space, Typography } from 'antd';
import { useRef, useState } from 'react';
import { useApiErrorHandler } from '../errors';
import { useI18n } from '../i18n';
import { uploadFile, UploadError } from './content';

/** 已上传的图片：表单里保存它，提交时只传 id */
export interface ImageValue {
  id: string;
  url: string | null;
}

/** 单张图片（封面等）：上传、预览、更换、移除 */
export function ImageUpload({
  value,
  onChange,
  hint,
}: {
  value?: ImageValue | null;
  onChange?: (value: ImageValue | null) => void;
  hint?: string;
}) {
  const { t } = useI18n();
  const { message } = App.useApp();
  const handleError = useApiErrorHandler();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const upload = async (file: File) => {
    setUploading(true);
    try {
      const uploaded = await uploadFile(file, 'CONTENT_IMAGE');
      onChange?.({ id: uploaded.id, url: uploaded.url });
    } catch (error) {
      if (error instanceof UploadError) message.error(t('upload.failed'));
      else handleError(error);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div>
      {value?.url && (
        <Image
          src={value.url}
          alt=""
          width="100%"
          style={{ aspectRatio: '2 / 1', objectFit: 'cover', borderRadius: 6, marginBottom: 8 }}
        />
      )}
      <Space>
        <Button
          icon={uploading ? <LoadingOutlined /> : <UploadOutlined />}
          disabled={uploading}
          onClick={() => input.current?.click()}
        >
          {value ? t('upload.replace') : t('upload.image')}
        </Button>
        {value && (
          <Button icon={<DeleteOutlined />} onClick={() => onChange?.(null)}>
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
        accept="image/jpeg,image/png,image/webp"
        style={{ display: 'none' }}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void upload(file);
        }}
      />
    </div>
  );
}
