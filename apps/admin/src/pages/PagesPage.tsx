import { PageContainer, ProTable, type ProColumns } from '@ant-design/pro-components';
import { Alert, Space, Tag, Tooltip } from 'antd';
import { useState } from 'react';
import { consentReadiness } from '../content/consentReadiness';
import { Link } from 'react-router';
import { call, client, MAX_PAGE_SIZE } from '../api';
import { recordColumns } from './recordList';
import { useAuth } from '../auth';
import { webUrl } from '../config';
import { pickText, useContentLocales, type ContentPage, type LText } from '../content/content';
import { useApiErrorHandler } from '../errors';
import { useI18n } from '../i18n';
import { formatDateTime } from '../utils';

/** 单页在官网上的地址（apps/web/src/lib/legal.ts）；没有列出的单页不单独成页 */
export const PAGE_PATHS: Record<string, string> = {
  USER_AGREEMENT: '/legal/user-agreement',
  PRIVACY_POLICY: '/legal/privacy-policy',
  LEGAL_NOTICE: '/legal/legal-notice',
  COOKIE_POLICY: '/legal/cookie-policy',
  MEMBERSHIP_NOTICE: '/legal/membership-notice',
  ID_INFO_NOTICE: '/legal/id-info-notice',
  GUARDIAN_NOTICE: '/legal/guardian-notice',
  ABOUT_INTRO: '/about',
};

/**
 * 草稿在最近一次发布之后又改过（列表里粗略判断）。
 * 发布本身也会更新修改时间，比发布时间晚几毫秒，所以留几秒余量；编辑页按内容精确比较。
 */
export function hasUnpublishedChanges(page: Pick<ContentPage, 'updatedAt' | 'publishedAt'>) {
  if (!page.publishedAt) return true;
  return new Date(page.updatedAt).getTime() - new Date(page.publishedAt).getTime() > 5000;
}

/** 单页与协议：用户协议、隐私政策、各类须知、联盟介绍（03 文档 §3.3） */
export function PagesPage() {
  const { t, pick } = useI18n();
  const { can } = useAuth();
  const handleError = useApiErrorHandler();
  const { defaultLocale } = useContentLocales();
  const canWrite = can('page:write');
  const [pages, setPages] = useState<ContentPage[]>();
  const groups = pages && consentReadiness(pages);
  const blocked = groups?.some((group) => group.blocked);

  const columns: ProColumns<ContentPage>[] = [
    {
      title: t('pages.titleField'),
      dataIndex: 'title',
      render: (_, row) => (
        <Space direction="vertical" size={0}>
          <Link to={`/pages/${row.key}`}>{pickText(row.title as LText, defaultLocale)}</Link>
          <code className="admin-meta">{row.key}</code>
        </Space>
      ),
    },
    {
      title: t('pages.requiresConsent'),
      dataIndex: 'requiresConsent',
      render: (_, row) =>
        row.requiresConsent ? <Tag color="purple">{t('pages.consentRequired')}</Tag> : '—',
    },
    {
      title: t('pages.currentVersion'),
      dataIndex: 'currentVersion',
      render: (_, row) =>
        row.currentVersion > 0 ? (
          <Space size={4}>
            {t('pages.versionNo', { no: row.currentVersion })}
            {hasUnpublishedChanges(row) && (
              <Tooltip title={t('pages.unpublishedHint')}>
                <Tag color="orange">{t('pages.unpublished')}</Tag>
              </Tooltip>
            )}
          </Space>
        ) : (
          <Tag>{t('pages.neverPublished')}</Tag>
        ),
    },
    {
      title: t('pages.publishedAt'),
      dataIndex: 'publishedAt',
      render: (_, row) => formatDateTime(row.publishedAt),
    },
    {
      title: t('common.updatedAt'),
      dataIndex: 'updatedAt',
      render: (_, row) => (
        <Tooltip title={row.updatedByName}>{formatDateTime(row.updatedAt)}</Tooltip>
      ),
    },
    {
      title: t('common.actions'),
      valueType: 'option',
      render: (_, row) => [
        <Link key="edit" to={`/pages/${row.key}`}>
          {canWrite ? t('common.edit') : t('common.view')}
        </Link>,
        PAGE_PATHS[row.key] && row.hasPublishedSnapshot && (
          <a
            key="site"
            href={webUrl(defaultLocale, PAGE_PATHS[row.key]!)}
            target="_blank"
            rel="noreferrer"
          >
            {t('pages.viewOnSite')}
          </a>
        ),
      ],
    },
  ];

  return (
    <PageContainer title={t('pages.title')} content={t('pages.intro')}>
      {groups && (
        <Alert
          style={{ marginBottom: 16 }}
          type={blocked ? 'warning' : 'success'}
          showIcon
          message={pick(['协议发布检查', 'Consent publication check'])}
          description={
            <Space direction="vertical">
              {groups.map((group) => (
                <Space key={group.name[1]} wrap>
                  <strong>{pick(group.name)}</strong>
                  <Tag color={group.blocked ? 'red' : 'green'}>
                    {group.blocked ? pick(['已阻断', 'Blocked']) : pick(['已齐备', 'Ready'])}
                  </Tag>
                  {group.items.map(({ key, name, page, problem }) => (
                    <Space key={key} size={4}>
                      {page ? (
                        <Link to={`/pages/${key}`}>{pick(name)}</Link>
                      ) : (
                        <span>
                          {pick(name)} · {key}
                        </span>
                      )}
                      {page &&
                        page.currentVersion > 0 &&
                        t('pages.versionNo', { no: page.currentVersion })}
                      {problem && <Tag color="orange">{pick(problem)}</Tag>}
                    </Space>
                  ))}
                </Space>
              ))}
              {blocked &&
                pick([
                  '点击协议名称核对版本，由有发布权限的管理员审核并发布正式文本。缺少页面时请联系运维补建。',
                  'Open each document to check its version. A publisher must review and publish approved text. Contact operations for missing pages.',
                ])}
            </Space>
          }
        />
      )}
      <ProTable<ContentPage>
        rowKey="key"
        className="record-list"
        columns={recordColumns(columns, 'title')}
        search={false}
        pagination={false}
        request={async () => {
          try {
            const result = await call(() =>
              client.GET('/api/admin/v1/pages', {
                params: { query: { page: 1, pageSize: MAX_PAGE_SIZE } },
              }),
            );
            setPages(result.items);
            return { data: result.items, total: result.total, success: true };
          } catch (error) {
            setPages(undefined);
            handleError(error);
            return { data: [], total: 0, success: false };
          }
        }}
      />
    </PageContainer>
  );
}
