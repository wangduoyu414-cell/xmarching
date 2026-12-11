import { PlusOutlined, PushpinFilled } from '@ant-design/icons';
import {
  PageContainer,
  ProTable,
  type ActionType,
  type ProColumns,
} from '@ant-design/pro-components';
import { useQuery } from '@tanstack/react-query';
import { App, Button, Space, Tooltip, theme } from 'antd';
import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { call, client, MAX_PAGE_SIZE } from '../api';
import { useAuth } from '../auth';
import {
  openPreview,
  pickText,
  useContentLocales,
  type ArticleListItem,
  type ArticleStatus,
  type LText,
} from '../content/content';
import { StatusTag } from '../content/StatusTag';
import { useApiErrorHandler } from '../errors';
import { useI18n } from '../i18n';
import { formatDateTime } from '../utils';

const STATUSES: ArticleStatus[] = ['DRAFT', 'SCHEDULED', 'PUBLISHED', 'OFFLINE'];

interface Filters {
  q?: string;
  channel?: 'NEWS' | 'LEARNING';
  categoryCode?: string;
  status?: ArticleStatus;
  tab: 'active' | 'deleted';
}

export function useArticleCategories() {
  return useQuery({
    queryKey: ['article-categories', 'all'],
    queryFn: () =>
      call(() =>
        client.GET('/api/admin/v1/article-categories', {
          params: { query: { page: 1, pageSize: MAX_PAGE_SIZE } },
        }),
      ),
    select: (data) => data.items,
  });
}

/** 文章列表：新闻、公告、培训、研学（03 文档 D8） */
export function ArticlesPage() {
  const { token } = theme.useToken();
  const { t } = useI18n();
  const { can } = useAuth();
  const { modal, message } = App.useApp();
  const navigate = useNavigate();
  const handleError = useApiErrorHandler();
  const { defaultLocale } = useContentLocales();
  const categories = useArticleCategories();
  const actionRef = useRef<ActionType>(null);
  const [tab, setTab] = useState<Filters['tab']>('active');
  const canWrite = can('article:write');
  const canPublish = can('article:publish');

  const categoryName = (code: string) => {
    const category = categories.data?.find((item) => item.code === code);
    return category ? pickText(category.name as LText, defaultLocale) : code;
  };

  const act = async (action: () => Promise<unknown>, done: string) => {
    try {
      await action();
      message.success(done);
      actionRef.current?.reload();
    } catch (error) {
      handleError(error);
    }
  };

  const confirmAct = (
    title: string,
    content: string,
    action: () => Promise<unknown>,
    done: string,
    danger = false,
  ) =>
    modal.confirm({
      title,
      content,
      okButtonProps: { danger },
      onOk: () => act(action, done),
    });

  const columns: ProColumns<ArticleListItem>[] = [
    { title: t('articles.keyword'), dataIndex: 'q', hideInTable: true },
    {
      title: t('articles.titleField'),
      dataIndex: 'title',
      search: false,
      width: 360,
      render: (_, row) => (
        <Space size={6}>
          {row.pinned && (
            <Tooltip title={t('articles.pinned')}>
              <PushpinFilled style={{ color: token.colorError }} />
            </Tooltip>
          )}
          {tab === 'active' ? (
            <Link to={`/articles/list/${row.id}`}>
              {pickText(row.title as LText, defaultLocale)}
            </Link>
          ) : (
            pickText(row.title as LText, defaultLocale)
          )}
        </Space>
      ),
    },
    {
      title: t('categories.channel'),
      dataIndex: 'channel',
      hideInTable: true,
      valueType: 'select',
      valueEnum: {
        NEWS: { text: t('categories.channel.NEWS') },
        LEARNING: { text: t('categories.channel.LEARNING') },
      },
    },
    {
      title: t('articles.category'),
      dataIndex: 'categoryCode',
      valueType: 'select',
      fieldProps: {
        options: categories.data?.map((item) => ({
          value: item.code,
          label: pickText(item.name as LText, defaultLocale),
        })),
      },
      render: (_, row) => categoryName(row.categoryCode),
    },
    {
      title: t('content.statusLabel'),
      dataIndex: 'status',
      valueType: 'select',
      valueEnum: Object.fromEntries(
        STATUSES.map((status) => [status, { text: t(`content.status.${status}`) }]),
      ),
      render: (_, row) => <StatusTag status={row.status} scheduledAt={row.scheduledAt} />,
    },
    {
      title: t('articles.publishedAt'),
      dataIndex: 'publishedAt',
      search: false,
      render: (_, row) => formatDateTime(row.publishedAt),
    },
    {
      title: t('common.updatedAt'),
      dataIndex: 'updatedAt',
      search: false,
      render: (_, row) => (
        <Tooltip title={row.updatedByName}>{formatDateTime(row.updatedAt)}</Tooltip>
      ),
    },
    {
      title: t('common.actions'),
      valueType: 'option',
      render: (_, row) => {
        const title = pickText(row.title as LText, defaultLocale);
        const path = { params: { path: { id: row.id } } };
        if (tab === 'deleted')
          return canWrite
            ? [
                <a
                  key="restore"
                  onClick={() =>
                    act(
                      () => call(() => client.POST('/api/admin/v1/articles/{id}/restore', path)),
                      t('common.restored'),
                    )
                  }
                >
                  {t('common.restore')}
                </a>,
              ]
            : [];
        return [
          <Link key="edit" to={`/articles/list/${row.id}`}>
            {canWrite ? t('common.edit') : t('common.view')}
          </Link>,
          <a
            key="preview"
            onClick={() => openPreview('article', row.id, defaultLocale).catch(handleError)}
          >
            {t('common.preview')}
          </a>,
          canPublish && (row.status === 'DRAFT' || row.status === 'OFFLINE') && (
            <a
              key="publish"
              onClick={() =>
                confirmAct(
                  t('content.publish'),
                  t('articles.publishConfirm', { title }),
                  () =>
                    call(() =>
                      client.POST('/api/admin/v1/articles/{id}/publish', { ...path, body: {} }),
                    ),
                  t('content.published'),
                )
              }
            >
              {t('content.publish')}
            </a>
          ),
          canPublish && (row.status === 'PUBLISHED' || row.status === 'SCHEDULED') && (
            <a
              key="offline"
              onClick={() =>
                confirmAct(
                  t('content.offline'),
                  t('articles.offlineConfirm', { title }),
                  () => call(() => client.POST('/api/admin/v1/articles/{id}/offline', path)),
                  t('content.offlined'),
                )
              }
            >
              {t('content.offline')}
            </a>
          ),
          canWrite && (
            <a
              key="delete"
              style={{ color: token.colorError }}
              onClick={() =>
                confirmAct(
                  t('common.delete'),
                  t('articles.deleteConfirm', { title }),
                  () => call(() => client.DELETE('/api/admin/v1/articles/{id}', path)),
                  t('common.deleted'),
                  true,
                )
              }
            >
              {t('common.delete')}
            </a>
          ),
        ];
      },
    },
  ];

  return (
    <PageContainer
      title={t('articles.title')}
      tabList={[
        { key: 'active', tab: t('common.inUse') },
        { key: 'deleted', tab: t('common.recycleBin') },
      ]}
      tabActiveKey={tab}
      onTabChange={(key) => setTab(key as Filters['tab'])}
    >
      <ProTable<ArticleListItem, Filters>
        rowKey="id"
        actionRef={actionRef}
        columns={columns}
        params={{ tab }}
        search={{ labelWidth: 'auto' }}
        pagination={{ defaultPageSize: 20, showSizeChanger: true }}
        scroll={{ x: 'max-content' }}
        request={async (params) => {
          try {
            const result = await call(() =>
              client.GET('/api/admin/v1/articles', {
                params: {
                  query: {
                    page: params.current,
                    pageSize: params.pageSize,
                    q: params.q?.trim() || undefined,
                    channel: params.channel,
                    categoryCode: params.categoryCode,
                    status: params.status,
                    deleted: params.tab === 'deleted' ? true : undefined,
                  },
                },
              }),
            );
            return { data: result.items, total: result.total, success: true };
          } catch (error) {
            handleError(error);
            return { data: [], total: 0, success: false };
          }
        }}
        toolBarRender={() =>
          tab === 'active' && canWrite
            ? [
                <Button
                  key="create"
                  type="primary"
                  icon={<PlusOutlined />}
                  onClick={() => navigate('/articles/list/new')}
                >
                  {t('articles.create')}
                </Button>,
              ]
            : []
        }
      />
    </PageContainer>
  );
}
