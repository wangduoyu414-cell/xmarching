import { FileOutlined, LockOutlined } from '@ant-design/icons';
import { AssetThumbnail } from './AssetThumbnail';
import { useI18n } from '../i18n';
import { display, type Row } from './model';
import './assets.css';

export function AssetPreview({ row }: { row: Row }) {
  const { locale, pick } = useI18n();
  const visible = row.visibility === 'PUBLIC' && row.status === 'READY';
  const src =
    visible &&
    typeof row.url === 'string' &&
    typeof row.mime === 'string' &&
    row.mime.startsWith('image/')
      ? row.url
      : null;
  const localized = display(row.alt, locale);
  return (
    <span className="asset-preview">
      <span className="asset-thumbnail">
        {src ? (
          <AssetThumbnail source={src} alt={localized === '—' ? '' : localized} />
        ) : visible ? (
          <FileOutlined />
        ) : (
          <LockOutlined aria-label={pick(['私有', 'Private'])} />
        )}
      </span>
      <span>
        <strong>{String(row.name)}</strong>
        {typeof row.width === 'number' && typeof row.height === 'number' && (
          <small>
            {row.width} × {row.height} px
          </small>
        )}
      </span>
    </span>
  );
}
