import { PlusOutlined } from '@ant-design/icons';
import {
  ModalForm,
  PageContainer,
  ProFormDigit,
  ProFormSelect,
  ProFormSwitch,
  ProFormText,
  ProTable,
  type ActionType,
  type ProColumns,
  type ProFormInstance,
} from '@ant-design/pro-components';
import { App, Button, Tag } from 'antd';
import { useRef, useState } from 'react';
import { call, client, MAX_PAGE_SIZE } from '../api';
import { recordColumns } from './recordList';
import { useAuth } from '../auth';
import {
  cleanText,
  pickText,
  useContentLocales,
  type ArticleCategory,
  type LText,
} from '../content/content';
import { useApiErrorHandler } from '../errors';
import { useI18n } from '../i18n';

const SCENES = ['GENERAL', 'EVENT', 'TRAINING', 'SHOP', 'MEMBERSHIP'] as const;
type Scene = (typeof SCENES)[number];

interface CategoryFormValues {
  code?: string;
  channel: ArticleCategory['channel'];
  name: LText;
  customerServiceScene: Scene;
  showAutoReply: boolean;
  enabled: boolean;
  sort: number;
}

/** 文章分类：新闻、公告属于“新闻资讯”，培训、研学属于“学习交流”（03 文档 D8） */
export function ArticleCategoriesPage() {
  const { t } = useI18n();
  const { can } = useAuth();
  const { modal, message } = App.useApp();
  const handleError = useApiErrorHandler();
  const { locales, defaultLocale } = useContentLocales();
  const actionRef = useRef<ActionType>(null);
  const formRef = useRef<ProFormInstance<CategoryFormValues>>(undefined);
  const [editing, setEditing] = useState<ArticleCategory | 'new' | null>(null);
  const canWrite = can('article:write');
  const reload = () => actionRef.current?.reload();

  const remove = (row: ArticleCategory) =>
    modal.confirm({
      title: t('common.delete'),
      content: t('categories.deleteConfirm', { name: pickText(row.name, defaultLocale) }),
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await call(() =>
            client.DELETE('/api/admin/v1/article-categories/{code}', {
              params: { path: { code: row.code } },
            }),
          );
          message.success(t('common.deleted'));
          reload();
        } catch (error) {
          handleError(error);
        }
      },
    });

  const columns: ProColumns<ArticleCategory>[] = [
    { title: t('categories.code'), dataIndex: 'code', render: (_, row) => <code>{row.code}</code> },
    {
      title: t('categories.name'),
      dataIndex: 'name',
      render: (_, row) => pickText(row.name, defaultLocale),
    },
    {
      title: t('categories.channel'),
      dataIndex: 'channel',
      render: (_, row) => (
        <Tag color={row.channel === 'NEWS' ? 'blue' : 'purple'}>
          {t(`categories.channel.${row.channel}`)}
        </Tag>
      ),
    },
    {
      title: t('categories.scene'),
      dataIndex: 'customerServiceScene',
      render: (_, row) => t(`categories.scene.${row.customerServiceScene as Scene}`),
    },
    {
      title: t('categories.showAutoReply'),
      dataIndex: 'showAutoReply',
      render: (_, row) => (row.showAutoReply ? t('common.yes') : t('common.no')),
    },
    {
      title: t('categories.enabled'),
      dataIndex: 'enabled',
      render: (_, row) =>
        row.enabled ? (
          <Tag color="success">{t('categories.enabled.on')}</Tag>
        ) : (
          <Tag>{t('categories.enabled.off')}</Tag>
        ),
    },
    { title: t('categories.sort'), dataIndex: 'sort' },
    {
      title: t('common.actions'),
      valueType: 'option',
      hideInTable: !canWrite,
      render: (_, row) => [
        <Button type="link" key="edit" onClick={() => setEditing(row)}>
          {t('common.edit')}
        </Button>,
        <Button type="link" danger key="delete" onClick={() => remove(row)}>
          {t('common.delete')}
        </Button>,
      ],
    },
  ];

  const current = editing === 'new' ? null : editing;

  return (
    <PageContainer title={t('categories.title')} content={t('categories.intro')}>
      <ProTable<ArticleCategory>
        rowKey="code"
        actionRef={actionRef}
        className="record-list"
        columns={recordColumns(columns, 'name')}
        search={false}
        pagination={{
          defaultPageSize: 20,
          showSizeChanger: true,
          pageSizeOptions: [20, 50, MAX_PAGE_SIZE],
        }}
        request={async ({ current = 1, pageSize = 20 }) => {
          try {
            const result = await call(() =>
              client.GET('/api/admin/v1/article-categories', {
                params: { query: { page: current, pageSize } },
              }),
            );
            return { data: result.items, total: result.total, success: true };
          } catch (error) {
            handleError(error);
            return { data: [], total: 0, success: false };
          }
        }}
        toolBarRender={() =>
          canWrite
            ? [
                <Button
                  key="create"
                  type="primary"
                  icon={<PlusOutlined />}
                  onClick={() => setEditing('new')}
                >
                  {t('categories.create')}
                </Button>,
              ]
            : []
        }
      />
      <ModalForm<CategoryFormValues>
        title={current ? t('categories.edit') : t('categories.create')}
        open={!!editing}
        formRef={formRef}
        width={560}
        modalProps={{ destroyOnHidden: true }}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        initialValues={
          current
            ? {
                channel: current.channel,
                name: current.name as LText,
                customerServiceScene: current.customerServiceScene as Scene,
                showAutoReply: current.showAutoReply,
                enabled: current.enabled,
                sort: current.sort ?? 0,
              }
            : {
                channel: 'NEWS',
                name: {},
                customerServiceScene: 'GENERAL',
                showAutoReply: false,
                enabled: true,
                sort: 0,
              }
        }
        onFinish={async (values) => {
          const body = {
            channel: values.channel,
            name: cleanText(values.name, locales),
            customerServiceScene: values.customerServiceScene,
            showAutoReply: values.showAutoReply,
            enabled: values.enabled,
            sort: values.sort,
          };
          try {
            if (current)
              await call(() =>
                client.PATCH('/api/admin/v1/article-categories/{code}', {
                  params: { path: { code: current.code } },
                  body,
                }),
              );
            else
              await call(() =>
                client.POST('/api/admin/v1/article-categories', {
                  body: { ...body, code: values.code ?? '' },
                }),
              );
            message.success(t('common.saved'));
            setEditing(null);
            reload();
            return true;
          } catch (error) {
            handleError(error, formRef.current);
            return false;
          }
        }}
      >
        {!current && (
          <ProFormText
            name="code"
            label={t('categories.code')}
            extra={t('categories.codeRule')}
            rules={[
              { required: true, message: t('common.required') },
              { pattern: /^[A-Z][A-Z0-9_]{0,29}$/, message: t('categories.codeRule') },
            ]}
          />
        )}
        <ProFormSelect
          name="channel"
          label={t('categories.channel')}
          extra={t('categories.channelHint')}
          options={(['NEWS', 'LEARNING'] as const).map((value) => ({
            value,
            label: t(`categories.channel.${value}`),
          }))}
          rules={[{ required: true, message: t('common.required') }]}
        />
        {locales.map((locale) => (
          <ProFormText
            key={locale.code}
            name={['name', locale.code]}
            label={`${t('categories.name')} · ${locale.name}`}
            rules={
              locale.isDefault
                ? [{ required: true, whitespace: true, message: t('common.required') }, { max: 50 }]
                : [{ max: 50 }]
            }
          />
        ))}
        <ProFormSelect
          name="customerServiceScene"
          label={t('categories.scene')}
          extra={t('categories.sceneHint')}
          options={SCENES.map((value) => ({ value, label: t(`categories.scene.${value}`) }))}
        />
        <ProFormSwitch
          name="showAutoReply"
          label={t('categories.showAutoReply')}
          extra={t('categories.showAutoReplyHint')}
        />
        <ProFormSwitch name="enabled" label={t('categories.enabled')} />
        <ProFormDigit
          name="sort"
          label={t('categories.sort')}
          extra={t('categories.sortHint')}
          min={0}
          fieldProps={{ precision: 0 }}
        />
      </ModalForm>
    </PageContainer>
  );
}
