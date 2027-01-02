import { PlusOutlined } from '@ant-design/icons';
import {
  ModalForm,
  PageContainer,
  ProFormDigit,
  ProFormSwitch,
  ProFormText,
  ProFormTextArea,
  ProTable,
  type ActionType,
  type ProColumns,
  type ProFormInstance,
} from '@ant-design/pro-components';
import { App, Button, Tag } from 'antd';
import { useRef, useState } from 'react';
import { call, client, MAX_PAGE_SIZE, type MembershipLevel } from '../api';
import { recordColumns } from './recordList';
import { useAuth } from '../auth';
import { cleanText, pickText, useContentLocales, type LText } from '../content/content';
import { useApiErrorHandler } from '../errors';
import { useI18n } from '../i18n';
import { DriveSettings } from './DriveSettings';
import { MembershipSettingsCard } from './MembershipSettingsCard';
import { useMembershipLevels } from './MembershipsPage';

interface LevelFormValues {
  code?: string;
  name: LText;
  description: LText;
  /** 折扣率，如 0.85；不打折留空 */
  registrationDiscountRate?: number | null;
  /** 有效月数；长期有效留空 */
  validityMonths?: number | null;
  requiresReview: boolean;
  enabled: boolean;
  sort: number;
}

/** 会员等级（03 文档 D7）：报名费折扣、有效期、是否需要审核。默认等级“普通会员” */
export function MembershipLevelsPage() {
  const { t, locale } = useI18n();
  const { can } = useAuth();
  const { modal, message } = App.useApp();
  const handleError = useApiErrorHandler();
  const { locales, defaultLocale } = useContentLocales();
  const actionRef = useRef<ActionType>(null);
  const formRef = useRef<ProFormInstance<LevelFormValues>>(undefined);
  const [tab, setTab] = useState<'active' | 'deleted'>('active');
  const [editing, setEditing] = useState<MembershipLevel | 'new' | null>(null);
  const levels = useMembershipLevels();
  const canWrite = can('membership:review');
  const reload = () => {
    actionRef.current?.reload();
    void levels.refetch();
  };

  const discount = (rate: number | null) => {
    if (rate == null || rate >= 1) return t('levels.noDiscount');
    return locale === 'zh-CN'
      ? t('levels.discountZh', { value: Math.round(rate * 100) / 10 })
      : t('levels.discountOff', { value: Math.round((1 - rate) * 100) });
  };

  const act = async (action: () => Promise<unknown>, done: string) => {
    try {
      await action();
      message.success(done);
      reload();
    } catch (error) {
      handleError(error);
    }
  };

  const columns: ProColumns<MembershipLevel>[] = [
    { title: t('levels.code'), dataIndex: 'code', render: (_, row) => <code>{row.code}</code> },
    {
      title: t('levels.name'),
      dataIndex: 'name',
      render: (_, row) => pickText(row.name as LText, defaultLocale),
    },
    {
      title: t('levels.discount'),
      dataIndex: 'registrationDiscountRate',
      render: (_, row) => discount(row.registrationDiscountRate),
    },
    {
      title: t('levels.validity'),
      dataIndex: 'validityMonths',
      render: (_, row) =>
        row.validityMonths
          ? t('levels.months', { count: row.validityMonths })
          : t('levels.noExpiry'),
    },
    {
      title: t('levels.requiresReview'),
      dataIndex: 'requiresReview',
      render: (_, row) => (row.requiresReview ? t('common.yes') : t('common.no')),
    },
    {
      title: t('levels.enabled'),
      dataIndex: 'enabled',
      render: (_, row) =>
        row.enabled ? (
          <Tag color="success">{t('levels.enabled.on')}</Tag>
        ) : (
          <Tag>{t('levels.enabled.off')}</Tag>
        ),
    },
    { title: t('levels.sort'), dataIndex: 'sort' },
    {
      title: t('common.actions'),
      valueType: 'option',
      hideInTable: !canWrite,
      render: (_, row) =>
        tab === 'deleted'
          ? [
              <Button
                type="link"
                key="restore"
                onClick={() =>
                  act(
                    () =>
                      call(() =>
                        client.POST('/api/admin/v1/membership-levels/{id}/restore', {
                          params: { path: { id: row.id } },
                        }),
                      ),
                    t('common.restored'),
                  )
                }
              >
                {t('common.restore')}
              </Button>,
            ]
          : [
              <Button type="link" key="edit" onClick={() => setEditing(row)}>
                {t('common.edit')}
              </Button>,
              <Button
                type="link"
                danger
                key="delete"
                onClick={() =>
                  modal.confirm({
                    title: t('common.delete'),
                    content: t('levels.deleteConfirm', {
                      name: pickText(row.name as LText, defaultLocale),
                    }),
                    okButtonProps: { danger: true },
                    onOk: () =>
                      act(
                        () =>
                          call(() =>
                            client.DELETE('/api/admin/v1/membership-levels/{id}', {
                              params: { path: { id: row.id } },
                            }),
                          ),
                        t('common.deleted'),
                      ),
                  })
                }
              >
                {t('common.delete')}
              </Button>,
            ],
    },
  ];

  const current = editing === 'new' ? null : editing;

  return (
    <PageContainer
      title={t('levels.title')}
      content={t('levels.intro')}
      tabList={[
        { key: 'active', tab: t('common.inUse') },
        { key: 'deleted', tab: t('common.recycleBin') },
      ]}
      tabActiveKey={tab}
      onTabChange={(key) => setTab(key as typeof tab)}
    >
      {tab === 'active' && <DriveSettings />}
      {tab === 'active' && <MembershipSettingsCard levels={levels.data ?? []} />}
      <ProTable<MembershipLevel, { tab: typeof tab }>
        rowKey="id"
        actionRef={actionRef}
        className="record-list"
        columns={recordColumns(columns, 'name')}
        params={{ tab }}
        search={false}
        pagination={false}
        request={async (params) => {
          try {
            const result = await call(() =>
              client.GET('/api/admin/v1/membership-levels', {
                params: {
                  query: {
                    page: 1,
                    pageSize: MAX_PAGE_SIZE,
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
                  onClick={() => setEditing('new')}
                >
                  {t('levels.create')}
                </Button>,
              ]
            : []
        }
      />
      <ModalForm<LevelFormValues>
        title={current ? t('levels.edit') : t('levels.create')}
        open={!!editing}
        formRef={formRef}
        width={600}
        modalProps={{ destroyOnHidden: true }}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        initialValues={
          current
            ? {
                name: current.name as LText,
                description: current.description as LText,
                registrationDiscountRate: current.registrationDiscountRate,
                validityMonths: current.validityMonths,
                requiresReview: current.requiresReview,
                enabled: current.enabled,
                sort: current.sort,
              }
            : { name: {}, description: {}, requiresReview: true, enabled: true, sort: 0 }
        }
        onFinish={async (values) => {
          const body = {
            name: cleanText(values.name, locales),
            description: cleanText(values.description, locales),
            registrationDiscountRate: values.registrationDiscountRate ?? null,
            validityMonths: values.validityMonths ?? null,
            requiresReview: values.requiresReview,
            enabled: values.enabled,
            sort: values.sort ?? 0,
          };
          try {
            if (current)
              await call(() =>
                client.PATCH('/api/admin/v1/membership-levels/{id}', {
                  params: { path: { id: current.id } },
                  body: { ...body, version: current.version },
                }),
              );
            else
              await call(() =>
                client.POST('/api/admin/v1/membership-levels', {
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
            label={t('levels.code')}
            extra={t('categories.codeRule')}
            rules={[
              { required: true, message: t('common.required') },
              { pattern: /^[A-Z][A-Z0-9_]{0,29}$/, message: t('categories.codeRule') },
            ]}
          />
        )}
        {locales.map((item) => (
          <ProFormText
            key={`name-${item.code}`}
            name={['name', item.code]}
            label={`${t('levels.name')} · ${item.name}`}
            rules={
              item.isDefault
                ? [{ required: true, whitespace: true, message: t('common.required') }, { max: 50 }]
                : [{ max: 50 }]
            }
          />
        ))}
        {locales.map((item) => (
          <ProFormTextArea
            key={`description-${item.code}`}
            name={['description', item.code]}
            label={`${t('levels.description')} · ${item.name}`}
            fieldProps={{ autoSize: { minRows: 1, maxRows: 4 }, maxLength: 500 }}
          />
        ))}
        <ProFormDigit
          name="registrationDiscountRate"
          label={t('levels.discountRate')}
          extra={t('levels.discountRateHint')}
          min={0.01}
          max={1}
          fieldProps={{ step: 0.05, precision: 2 }}
        />
        <ProFormDigit
          name="validityMonths"
          label={t('levels.validityMonths')}
          extra={t('levels.validityMonthsHint')}
          min={1}
          fieldProps={{ precision: 0 }}
        />
        <ProFormSwitch
          name="requiresReview"
          label={t('levels.requiresReview')}
          extra={t('levels.requiresReviewHint')}
        />
        <ProFormSwitch name="enabled" label={t('levels.enabled')} />
        <ProFormDigit
          name="sort"
          label={t('levels.sort')}
          extra={t('categories.sortHint')}
          min={0}
          fieldProps={{ precision: 0 }}
        />
      </ModalForm>
    </PageContainer>
  );
}
