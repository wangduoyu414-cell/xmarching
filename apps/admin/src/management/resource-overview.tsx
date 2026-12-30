import { useQuery } from '@tanstack/react-query';
import { Tag } from 'antd';
import { useAuth } from '../auth';
import { useI18n, type AdminLocale, type Bilingual } from '../i18n';
import { AssetPreview } from './AssetPreview';
import { byteLabel } from './asset-queue';
import { optionKey } from './option-search';
import { display, isRow, label, queryFor, request, rowsOf, type Row } from './model';

const badges = new Set(['status', 'enabled', 'visibility']);
const highlights = new Set([
  'user',
  'country',
  'visibility',
  'contactName',
  'channel',
  'type',
  'stock',
  'priceBase',
  'totalBase',
  'entityType',
  'flagReason',
  'level',
  'participantCount',
  'refundStatus',
  'purpose',
  'size',
  'seasonId',
  'categoryId',
  'video',
  'value',
  'access',
  'paidAt',
  'updatedAt',
  'startAt',
  'endAt',
  'positionLabel',
  'region',
  'locale',
]);

export function columnRole(list: string, columns: string[], key: string) {
  if (key === columns[0]) return 'desk-primary';
  const badge =
    list === 'files' ? 'visibility' : columns.find((k) => badges.has(k) && k !== columns[0]);
  if (key === badge) return 'desk-badge';
  if (list === 'users') return 'desk-summary';
  const preferred = columns
    .slice(1)
    .filter((k) => k !== badge && highlights.has(k))
    .slice(0, 3);
  return (preferred.length ? preferred : columns.slice(1, 3)).includes(key)
    ? 'desk-summary'
    : 'desk-secondary';
}

export function UserIdentity({ row, confirm = false }: { row: Row; confirm?: boolean }) {
  const { locale } = useI18n();
  const masks = [row.phoneMasked, row.emailMasked].filter(
    (value): value is string => typeof value === 'string' && !!value,
  );
  const id = String(row.id);
  return (
    <span className="desk-user-identity">
      <span>{display(row.nickname ?? row.realName, locale)}</span>
      <span className="admin-meta" title={id}>
        ID {masks.length && id.length > 8 ? '…' + id.slice(-8) : id}
      </span>
      {confirm && masks.length > 0 && <span>{masks.join(' · ')}</span>}
    </span>
  );
}

export function useResourceLabels(list: string, owner: string, rows: Row[]) {
  const { can } = useAuth();
  const { locale, pick } = useI18n();
  const source =
    list === 'works' && can('season:read') && rows.some((r) => r.seasonId)
      ? 'seasons'
      : list === 'products' && can('product:read') && rows.some((r) => r.categoryId)
        ? 'product-categories'
        : '';
  const references = useQuery({
    queryKey: optionKey(source, locale, '', 1, {}, owner),
    enabled: !!source,
    queryFn: () =>
      request('get', source, {
        query: 'page' in queryFor(source) ? { page: 1, pageSize: 100 } : {},
      }),
    staleTime: 60000,
  });
  const names = new Map(
    rowsOf(references.data).map((r) => [String(r.id), display(r.name ?? r.year, locale)]),
  );
  function heading(key: string, custom?: Bilingual) {
    if (custom) return pick(custom);
    if (key === 'priceBase') return pick(['人民币价', 'Price in CNY']);
    if (key === 'size' && list === 'files') return pick(['大小', 'Size']);
    if (key === 'video') return pick(['视频状态', 'Video status']);
    if (key === 'categoryId' && list === 'products') return pick(['商品分类', 'Category']);
    return label(key, locale);
  }
  function cell(key: string, row: Row) {
    const value = row[key];
    if (list === 'users' && key === 'nickname') return <UserIdentity row={row} />;
    if (list === 'files' && key === 'name') return <AssetPreview row={row} />;
    if (list === 'files' && key === 'size' && typeof value === 'number') return byteLabel(value);
    if (key === 'video' && isRow(value) && value.status) return status(value.status, locale);
    if (key === 'status') return status(value, locale);
    if (key === 'enabled' && typeof value === 'boolean')
      return (
        <Tag color={value ? 'success' : 'default'}>
          {value ? pick(['已启用', 'Enabled']) : pick(['已停用', 'Disabled'])}
        </Tag>
      );
    if (list === 'files' && key === 'visibility')
      return <Tag color={value === 'PUBLIC' ? 'default' : 'warning'}>{display(value, locale)}</Tag>;
    if (
      typeof value === 'string' &&
      ((list === 'works' && key === 'seasonId') || (list === 'products' && key === 'categoryId'))
    )
      return names.get(value) ?? value;
    return display(value, locale);
  }
  return { cell, heading };
}

function status(value: unknown, locale: AdminLocale) {
  const code = String(value);
  const color = [
    'PUBLISHED',
    'CONFIRMED',
    'READY',
    'ACTIVE',
    'COMPLETED',
    'ON_SALE',
    'PAID',
  ].includes(code)
    ? 'success'
    : [
          'PENDING_REVIEW',
          'SUBMITTED',
          'PENDING',
          'AWAITING_PAYMENT',
          'PENDING_CONFIRM',
          'PROCESSING',
        ].includes(code)
      ? 'warning'
      : ['FAILED', 'REJECTED'].includes(code)
        ? 'error'
        : 'default';
  return (
    <Tag color={color}>
      {locale === 'en' && typeof value === 'string'
        ? label(value.toLowerCase(), locale)
        : display(value, locale)}
    </Tag>
  );
}
