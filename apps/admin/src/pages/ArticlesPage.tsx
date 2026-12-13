import { useListReturn, useReturnRow } from '../useListReturn';
import { TranslationReadiness } from '../content/TranslationReadiness';
import { ArticleDraftDialog, ArticleDraftTag } from '../content/ArticleDraftDialog';
import { useDialogLeave } from '../content/useDialogLeave';
import { articleAccess, withdrawalRevisionHint } from '../content/articleAccess';
import { useArticleCategories } from '../content/articleCategories';
import { hasArticleRevision } from './dailyContent';
import { PlusOutlined, PushpinFilled } from '@ant-design/icons';
import {
  PageContainer,
  ProTable,
  type ActionType,
  type ProColumns,
  type ProFormInstance,
} from '@ant-design/pro-components';
import { Alert, App, Button, Space, Tooltip, theme } from 'antd';
import { useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { call, client } from '../api';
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
const EMPTY_FILTERS = {
  q: undefined,
  channel: undefined,
  categoryCode: undefined,
  status: undefined,
};

interface Filters {
  q?: string;
  channel?: 'NEWS' | 'LEARNING';
  categoryCode?: string;
  status?: ArticleStatus;
  tab: 'active' | 'deleted';
}

/** 文章列表：新闻、公告、培训、研学（03 文档 D8） */
export function ArticlesPage() {
  const { token } = theme.useToken();
  const { t, pick } = useI18n();
  const { can } = useAuth();
  const { modal, message } = App.useApp();
  const navigate = useNavigate();
  const handleError = useApiErrorHandler();
  const { defaultLocale } = useContentLocales();
  const categories = useArticleCategories('all');
  const actionRef = useRef<ActionType>(null);
  const formRef = useRef<ProFormInstance | undefined>(undefined);
  const [context, setContext, owner] = useListReturn('articles:list', {
    tab: 'active' as Filters['tab'],
    page: 1,
    pageSize: 20,
    filters: { ...EMPTY_FILTERS } as Omit<Filters, 'tab'>,
    anchor: undefined as string | undefined,
  });
  const { tab, page, pageSize, filters } = context;
  const [ready, setReady] = useState(false);
  const [revisionId, setRevisionId] = useState<string>();
  const reportStatus = useDialogLeave();
  const returnRef = useReturnRow(owner + ':articles:list', context.anchor, ready);
  const rememberRow = (id: string) => setContext((state) => ({ ...state, anchor: id }));
  const canWrite = can('article:write');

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
    content: ReactNode,
    action: () => Promise<unknown>,
    done: string,
    danger = false,
  ) =>
    modal.confirm({
      title,
      content,
      width: typeof content === 'string' ? undefined : 760,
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
            <Link to={`/articles/list/${row.id}`} onClick={() => rememberRow(row.id)}>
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
      render: (_, row) => (
        <Space wrap>
          <StatusTag status={row.status} scheduledAt={row.scheduledAt} />
          {tab === 'active' && hasArticleRevision(row) && <ArticleDraftTag />}
        </Space>
      ),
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
        const { canPublish, canRevise } = articleAccess(
          can,
          categories.data?.find((item) => item.code === row.categoryCode)?.channel,
        );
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
          <Link key="edit" to={`/articles/list/${row.id}`} onClick={() => rememberRow(row.id)}>
            {canWrite ? t('common.edit') : t('common.view')}
          </Link>,
          <a
            key="preview"
            onClick={() => openPreview('article', row.id, defaultLocale).catch(handleError)}
          >
            {t('common.preview')}
          </a>,
          hasArticleRevision(row) && (canPublish || canRevise) && (
            <a key="revision" onClick={() => setRevisionId(row.id)}>
              {canPublish
                ? pick(['审核改稿', 'Review revision'])
                : pick(['继续改稿', 'Edit revision'])}
            </a>
          ),
          canPublish && (row.status === 'DRAFT' || row.status === 'OFFLINE') && (
            <a
              key="publish"
              onClick={() =>
                confirmAct(
                  t('content.publish'),
                  <TranslationReadiness kind="ARTICLE" record={row} publication />,
                  () =>
                    call(() =>
                      client.POST('/api/admin/v1/articles/{id}/publish', {
                        ...path,
                        body: { expectedVersion: row.version },
                      }),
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
                  t('articles.offlineConfirm', { title }) +
                    (row.hasDraft ? ' ' + pick(withdrawalRevisionHint) : ''),
                  () =>
                    call(() =>
                      client.POST('/api/admin/v1/articles/{id}/offline', {
                        ...path,
                        body: { expectedVersion: row.version },
                      }),
                    ),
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
      onTabChange={(key) =>
        setContext((state) => ({
          ...state,
          tab: key as Filters['tab'],
          page: 1,
          anchor: undefined,
        }))
      }
    >
      <div ref={returnRef}>
        {categories.isError && <Alert type="error" showIcon message={categories.error.message} />}
        <ProTable<ArticleListItem, Filters>
          rowKey="id"
          actionRef={actionRef}
          columns={columns}
          params={{ ...EMPTY_FILTERS, ...filters, tab }}
          formRef={formRef}
          search={{ labelWidth: 'auto' }}
          form={{ initialValues: filters }}
          onSubmit={(values) =>
            setContext((state) => ({
              ...state,
              page: 1,
              anchor: undefined,
              filters: {
                q: values.q,
                channel: values.channel,
                categoryCode: values.categoryCode,
                status: values.status,
              },
            }))
          }
          onReset={() => {
            formRef.current?.setFieldsValue(EMPTY_FILTERS);
            setContext((state) => ({
              ...state,
              page: 1,
              filters: { ...EMPTY_FILTERS },
              anchor: undefined,
            }));
          }}
          onLoad={() => setReady(true)}
          pagination={{
            current: page,
            pageSize,
            showSizeChanger: true,
            onChange: (page, pageSize) =>
              setContext((state) =>
                state.page === page && state.pageSize === pageSize
                  ? state
                  : { ...state, page, pageSize, anchor: undefined },
              ),
          }}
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
      </div>
      {revisionId && (
        <ArticleDraftDialog
          id={revisionId}
          reportStatus={reportStatus}
          close={() => {
            setRevisionId(undefined);
            void actionRef.current?.reload();
          }}
        />
      )}
    </PageContainer>
  );
}
