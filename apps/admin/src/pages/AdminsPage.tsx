import { PlusOutlined } from '@ant-design/icons';
import {
  ModalForm,
  PageContainer,
  ProFormSelect,
  ProFormText,
  ProTable,
  type ActionType,
  type ProColumns,
  type ProFormInstance,
} from '@ant-design/pro-components';
import { useQuery } from '@tanstack/react-query';
import { App, Button, Space, Tag, Tooltip, Typography, theme } from 'antd';
import dayjs from 'dayjs';
import { useRef, useState } from 'react';
import { call, client, MAX_PAGE_SIZE, type AdminDetail, type AdminListItem } from '../api';
import { useAuth } from '../auth';
import { useApiErrorHandler } from '../errors';
import { useI18n } from '../i18n';
import { formatDateTime, generatePassword, passwordRules } from '../utils';

type Status = AdminListItem['status'];
type Editing = { mode: 'create' } | { mode: 'edit'; admin: AdminDetail };

interface AdminFormValues {
  username?: string;
  password?: string;
  displayName: string;
  email?: string;
  phone?: string;
  status?: Status;
  roleIds: string[];
}

/** 空字符串不提交：后端对 email 等字段做格式校验 */
const optional = (value?: string) => (value?.trim() ? value.trim() : undefined);

export function useRoleOptions() {
  return useQuery({
    queryKey: ['roles', 'all'],
    queryFn: () =>
      call(() =>
        client.GET('/api/admin/v1/roles', {
          params: { query: { page: 1, pageSize: MAX_PAGE_SIZE } },
        }),
      ),
    select: (data) => data.items,
  });
}

export function AdminsPage() {
  const { token } = theme.useToken();
  const { t } = useI18n();
  const { me } = useAuth();
  const { message, modal } = App.useApp();
  const handleError = useApiErrorHandler();
  const actionRef = useRef<ActionType>(null);
  const formRef = useRef<ProFormInstance<AdminFormValues>>(undefined);
  const [tab, setTab] = useState<'active' | 'deleted'>('active');
  const [editing, setEditing] = useState<Editing | null>(null);
  const roles = useRoleOptions();

  const reload = () => actionRef.current?.reload();
  const act = async (action: () => Promise<unknown>, done: string) => {
    try {
      await action();
      message.success(done);
      reload();
    } catch (error) {
      handleError(error);
    }
  };

  const openEdit = async (id: string) => {
    try {
      setEditing({
        mode: 'edit',
        admin: await call(() =>
          client.GET('/api/admin/v1/admins/{id}', { params: { path: { id } } }),
        ),
      });
    } catch (error) {
      handleError(error);
    }
  };

  const resetPassword = (row: AdminListItem) =>
    modal.confirm({
      title: t('admins.resetPassword'),
      content: t('admins.resetPasswordConfirm', { name: row.displayName }),
      onOk: async () => {
        try {
          const { temporaryPassword } = await call(() =>
            client.POST('/api/admin/v1/admins/{id}/reset-password', {
              params: { path: { id: row.id } },
            }),
          );
          modal.success({
            title: t('admins.temporaryPassword'),
            content: (
              <>
                <Typography.Paragraph copyable code style={{ fontSize: 16 }}>
                  {temporaryPassword}
                </Typography.Paragraph>
                <Typography.Text type="secondary">
                  {t('admins.temporaryPasswordHint')}
                </Typography.Text>
              </>
            ),
          });
          reload();
        } catch (error) {
          handleError(error);
        }
      },
    });

  const columns: ProColumns<AdminListItem>[] = [
    {
      title: t('admins.username'),
      dataIndex: 'username',
      search: false,
      render: (_, row) => (
        <Space size={4}>
          {row.username}
          {row.id === me?.id && <Tag color="blue">{t('admins.self')}</Tag>}
        </Space>
      ),
    },
    { title: t('admins.displayName'), dataIndex: 'displayName', search: false },
    { title: t('admins.email'), dataIndex: 'email', search: false, ellipsis: true },
    { title: t('admins.phone'), dataIndex: 'phone', search: false },
    {
      title: t('admins.status'),
      dataIndex: 'status',
      valueType: 'select',
      valueEnum: {
        ACTIVE: { text: t('admins.status.ACTIVE'), status: 'Success' },
        DISABLED: { text: t('admins.status.DISABLED'), status: 'Default' },
      },
      render: (dom, row) => (
        <Space size={4} wrap>
          {dom}
          {row.mustChangePassword && <Tag color="orange">{t('admins.mustChange')}</Tag>}
          {row.lockedUntil && dayjs(row.lockedUntil).isAfter(dayjs()) && (
            <Tag color="red">
              {t('admins.lockedUntil')} {formatDateTime(row.lockedUntil)}
            </Tag>
          )}
        </Space>
      ),
    },
    {
      title: t('admins.roles'),
      dataIndex: 'roleCode',
      hideInTable: true,
      valueType: 'select',
      fieldProps: { options: roles.data?.map((role) => ({ label: role.name, value: role.code })) },
    },
    {
      title: t('admins.mfa'),
      dataIndex: 'totpEnabled',
      search: false,
      render: (_, row) =>
        row.totpEnabled ? <Tag color="success">{t('mfa.on')}</Tag> : <Tag>{t('mfa.off')}</Tag>,
    },
    {
      title: t('admins.lastLogin'),
      dataIndex: 'lastLoginAt',
      search: false,
      render: (_, row) =>
        row.lastLoginAt ? (
          <Tooltip title={row.lastLoginIp}>{formatDateTime(row.lastLoginAt)}</Tooltip>
        ) : (
          '—'
        ),
    },
    {
      title: t('common.createdAt'),
      dataIndex: 'createdAt',
      search: false,
      sorter: true,
      render: (_, row) => formatDateTime(row.createdAt),
    },
    {
      title: t('common.actions'),
      valueType: 'option',
      render: (_, row) =>
        tab === 'deleted'
          ? [
              <a
                key="restore"
                onClick={() =>
                  act(
                    () =>
                      call(() =>
                        client.POST('/api/admin/v1/admins/{id}/restore', {
                          params: { path: { id: row.id } },
                        }),
                      ),
                    t('admins.restoreHint'),
                  )
                }
              >
                {t('common.restore')}
              </a>,
            ]
          : [
              <a key="edit" onClick={() => openEdit(row.id)}>
                {t('common.edit')}
              </a>,
              <a key="password" onClick={() => resetPassword(row)}>
                {t('admins.resetPassword')}
              </a>,
              row.totpEnabled && (
                <a
                  key="2fa"
                  onClick={() =>
                    modal.confirm({
                      title: t('admins.reset2fa'),
                      content: t('admins.reset2faConfirm', { name: row.displayName }),
                      onOk: () =>
                        act(
                          () =>
                            call(() =>
                              client.POST('/api/admin/v1/admins/{id}/reset-2fa', {
                                params: { path: { id: row.id } },
                              }),
                            ),
                          t('admins.reset2faDone'),
                        ),
                    })
                  }
                >
                  {t('admins.reset2fa')}
                </a>
              ),
              row.id !== me?.id && (
                <a
                  key="delete"
                  style={{ color: token.colorError }}
                  onClick={() =>
                    modal.confirm({
                      title: t('common.delete'),
                      content: t('admins.deleteConfirm', { name: row.displayName }),
                      okButtonProps: { danger: true },
                      onOk: () =>
                        act(
                          () =>
                            call(() =>
                              client.DELETE('/api/admin/v1/admins/{id}', {
                                params: { path: { id: row.id } },
                              }),
                            ),
                          t('common.deleted'),
                        ),
                    })
                  }
                >
                  {t('common.delete')}
                </a>
              ),
            ],
    },
  ];

  const isSelf = editing?.mode === 'edit' && editing.admin.id === me?.id;

  return (
    <PageContainer
      title={t('admins.title')}
      tabList={[
        { key: 'active', tab: t('common.inUse') },
        { key: 'deleted', tab: t('common.recycleBin') },
      ]}
      tabActiveKey={tab}
      onTabChange={(key) => setTab(key as typeof tab)}
    >
      <ProTable<AdminListItem, { status?: Status; roleCode?: string; tab: typeof tab }>
        rowKey="id"
        actionRef={actionRef}
        columns={columns}
        params={{ tab }}
        search={{ labelWidth: 'auto' }}
        pagination={{ defaultPageSize: 20, showSizeChanger: true }}
        scroll={{ x: 'max-content' }}
        request={async (params, sort) => {
          try {
            const order = sort.createdAt;
            const result = await call(() =>
              client.GET('/api/admin/v1/admins', {
                params: {
                  query: {
                    page: params.current,
                    pageSize: params.pageSize,
                    status: params.status,
                    roleCode: params.roleCode,
                    deleted: params.tab === 'deleted' ? true : undefined,
                    sort: order ? `${order === 'descend' ? '-' : ''}createdAt` : undefined,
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
          tab === 'active'
            ? [
                <Button
                  key="create"
                  type="primary"
                  icon={<PlusOutlined />}
                  onClick={() => setEditing({ mode: 'create' })}
                >
                  {t('admins.create')}
                </Button>,
              ]
            : []
        }
      />
      <ModalForm<AdminFormValues>
        title={editing?.mode === 'edit' ? t('admins.edit') : t('admins.create')}
        open={!!editing}
        formRef={formRef}
        width={520}
        modalProps={{ destroyOnHidden: true }}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        initialValues={
          editing?.mode === 'edit'
            ? {
                displayName: editing.admin.displayName,
                email: editing.admin.email ?? undefined,
                phone: editing.admin.phone ?? undefined,
                status: editing.admin.status,
                roleIds: editing.admin.roles.map((role) => role.id),
              }
            : { roleIds: [] }
        }
        onFinish={async (values) => {
          try {
            const common = {
              displayName: values.displayName,
              email: optional(values.email),
              phone: optional(values.phone),
              roleIds: values.roleIds,
            };
            if (editing?.mode === 'edit') {
              const id = editing.admin.id;
              await call(() =>
                client.PATCH('/api/admin/v1/admins/{id}', {
                  params: { path: { id } },
                  body: { ...common, status: values.status },
                }),
              );
            } else {
              await call(() =>
                client.POST('/api/admin/v1/admins', {
                  body: {
                    ...common,
                    username: values.username ?? '',
                    password: values.password ?? '',
                  },
                }),
              );
            }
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
        {editing?.mode !== 'edit' && (
          <>
            <ProFormText
              name="username"
              label={t('admins.username')}
              extra={t('admins.usernameRule')}
              rules={[
                { required: true, message: t('common.required') },
                { pattern: /^[A-Za-z0-9_]{4,50}$/, message: t('admins.usernameRule') },
              ]}
              fieldProps={{ autoComplete: 'off' }}
            />
            <ProFormText
              name="password"
              label={t('admins.initialPassword')}
              extra={
                <>
                  {t('password.rule')}
                  <br />
                  {t('admins.initialPasswordHint')}
                </>
              }
              rules={passwordRules(t)}
              fieldProps={{
                autoComplete: 'new-password',
                suffix: (
                  <a onClick={() => formRef.current?.setFieldValue('password', generatePassword())}>
                    {t('admins.generate')}
                  </a>
                ),
              }}
            />
          </>
        )}
        <ProFormText
          name="displayName"
          label={t('admins.displayName')}
          rules={[{ required: true, message: t('common.required') }, { max: 50 }]}
        />
        <ProFormText
          name="email"
          label={t('admins.email')}
          rules={[{ type: 'email' }, { max: 254 }]}
        />
        <ProFormText name="phone" label={t('admins.phone')} rules={[{ max: 20 }]} />
        {editing?.mode === 'edit' && (
          <ProFormSelect
            name="status"
            label={t('admins.status')}
            disabled={isSelf}
            options={[
              { label: t('admins.status.ACTIVE'), value: 'ACTIVE' },
              { label: t('admins.status.DISABLED'), value: 'DISABLED' },
            ]}
          />
        )}
        <ProFormSelect
          name="roleIds"
          label={t('admins.roles')}
          mode="multiple"
          rules={[{ required: true, message: t('common.required') }]}
          options={roles.data?.map((role) => ({ label: role.name, value: role.id }))}
        />
      </ModalForm>
    </PageContainer>
  );
}
