import { Tag } from 'antd';
import { useI18n } from '../i18n';
import { formatDateTime } from '../utils';
import type { ArticleStatus } from './content';

const COLORS: Record<ArticleStatus, string> = {
  DRAFT: 'default',
  SCHEDULED: 'processing',
  PUBLISHED: 'success',
  OFFLINE: 'warning',
};

/** 发布状态；定时发布同时显示时间 */
export function StatusTag({
  status,
  scheduledAt,
}: {
  status: ArticleStatus;
  scheduledAt?: string | null;
}) {
  const { t } = useI18n();
  return (
    <Tag color={COLORS[status]}>
      {t(`content.status.${status}`)}
      {status === 'SCHEDULED' && scheduledAt ? ` · ${formatDateTime(scheduledAt)}` : ''}
    </Tag>
  );
}
