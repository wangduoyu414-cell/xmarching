import { PlusOutlined } from '@ant-design/icons';
import {
  ModalForm,
  PageContainer,
  ProForm,
  ProFormText,
  ProFormTextArea,
  ProTable,
  type ActionType,
  type ProColumns,
  type ProFormInstance,
} from '@ant-design/pro-components';
import { useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Checkbox, Tag, theme } from 'antd';
import { useRef, useState } from 'react';
import { call, client, type Role } from '../api';
import { useApiErrorHandler } from '../errors';
import { useI18n } from '../i18n';
import { PERMISSION_GROUPS } from '../permissions';
import { formatDateTime } from '../utils';
import './roles.css';

interface RoleFormValues {
  code?: string;
  name: string;
  description?: string;
  permissions: string[];
}

/** 按资源分组勾选权限；分组标题可整组勾选 */
function PermissionPicker({
  value = [],
  onChange,
  disabled,
}: {
  value?: string[];
  onChange?: (value: string[]) => void;
  disabled?: boolean;
}) {
  const { t, pick } = useI18n();
  const selected = new Set(value);
  const replaceGroup = (codes: string[], next: string[]) =>
    onChange?.([...value.filter((code) => !codes.includes(code)), ...next]);
  const allCodes = PERMISSION_GROUPS.flatMap((group) => group.items.map((item) => item.code));

  return (
    <div className="permission-picker">
      <div className="permission-row permission-row-all">
        <Checkbox
          disabled={disabled}
          checked={allCodes.every((code) => selected.has(code))}
          indeterminate={value.length > 0 && !allCodes.every((code) => selected.has(code))}
          onChange={(e) => onChange?.(e.target.checked ? allCodes : [])}
        >
          {t('roles.selectAll')}
        </Checkbox>
      </div>
      {PERMISSION_GROUPS.map((group) => {
        const codes = group.items.map((item) => item.code);
        const checked = codes.filter((code) => selected.has(code));
        return (
          <div key={group.resource} className="permission-row">
            <Checkbox
              className="permission-group"
              disabled={disabled}
              checked={checked.length === codes.length}
              indeterminate={checked.length > 0 && checked.length < codes.length}
              onChange={(e) => replaceGroup(codes, e.target.checked ? codes : [])}
            >
              {pick(group.name)}
            </Checkbox>
            <Checkbox.Group
              disabled={disabled}
              value={checked}
              options={group.items.map((item) => ({ label: pick(item.name), value: item.code }))}
              onChange={(next) => replaceGroup(codes, next as string[])}
            />
          </div>
        );
      })}
    </div>
  );
}

export function RolesPage() {
  const { token } = theme.useToken();
  const { t } = useI18n();
  const { message, modal } = App.useApp();
  const handleError = useApiErrorHandler();
  const queryClient = useQueryClient();
  const actionRef = useRef<ActionType>(null);
  const formRef = useRef<ProFormInstance<RoleFormValues>>(undefined);
  const [editing, setEditing] = useState<Role | 'new' | null>(null);

  const reload = () => {
    actionRef.current?.reload();
    // 管理员页面的角色下拉框也要更新
    void queryClient.invalidateQueries({ queryKey: ['roles'] });
  };
  const isSuperAdmin = editing !== 'new' && editing?.code === 'SUPER_ADMIN';

  const columns: ProColumns<Role>[] = [
    { title: t('roles.name'), dataIndex: 'name' },
    { title: t('roles.code'), dataIndex: 'code', copyable: true },
    { title: t('roles.description'), dataIndex: 'description', ellipsis: true },
    {
      title: t('roles.type'),
      dataIndex: 'builtIn',
      render: (_, row) =>
        row.builtIn ? <Tag color="blue">{t('roles.builtIn')}</Tag> : <Tag>{t('roles.custom')}</Tag>,
    },
    {
      title: t('roles.permissions'),
      dataIndex: 'permissions',
      render: (_, row) => t('roles.permissionCount', { count: row.permissions.length }),
    },
    {
      title: t('common.updatedAt'),
      dataIndex: 'updatedAt',
      render: (_, row) => formatDateTime(row.updatedAt),
    },
    {
      title: t('common.actions'),
      valueType: 'option',
      render: (_, row) => [
        <a key="edit" onClick={() => setEditing(row)}>
          {t('common.edit')}
        </a>,
        !row.builtIn && (
          <a
            key="delete"
            style={{ color: token.colorError }}
            onClick={() =>
              modal.confirm({
                title: t('common.delete'),
                content: t('roles.deleteConfirm', { name: row.name }),
                okButtonProps: { danger: true },
                onOk: async () => {
                  try {
                    await call(() =>
                      client.DELETE('/api/admin/v1/roles/{id}', {
                        params: { path: { id: row.id } },
                      }),
                    );
                    message.success(t('common.deleted'));
                    reload();
                  } catch (error) {
                    handleError(error);
                  }
                },
              })
            }
          >
            {t('common.delete')}
          </a>
        ),
      ],
    },
  ];

  return (
    <PageContainer title={t('roles.title')}>
      <ProTable<Role>
        rowKey="id"
        actionRef={actionRef}
        columns={columns}
        search={false}
        pagination={{ defaultPageSize: 20 }}
        scroll={{ x: 'max-content' }}
        request={async (params) => {
          try {
            const result = await call(() =>
              client.GET('/api/admin/v1/roles', {
                params: { query: { page: params.current, pageSize: params.pageSize } },
              }),
            );
            return { data: result.items, total: result.total, success: true };
          } catch (error) {
            handleError(error);
            return { data: [], total: 0, success: false };
          }
        }}
        toolBarRender={() => [
          <Button
            key="create"
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => setEditing('new')}
          >
            {t('roles.create')}
          </Button>,
        ]}
      />
      <ModalForm<RoleFormValues>
        title={editing === 'new' ? t('roles.create') : t('roles.edit')}
        open={!!editing}
        formRef={formRef}
        width={760}
        modalProps={{ destroyOnHidden: true }}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        initialValues={
          editing && editing !== 'new'
            ? {
                name: editing.name,
                description: editing.description ?? undefined,
                permissions: editing.permissions,
              }
            : { permissions: [] }
        }
        onFinish={async (values) => {
          try {
            const description = values.description?.trim() || undefined;
            if (editing === 'new') {
              await call(() =>
                client.POST('/api/admin/v1/roles', {
                  body: {
                    code: values.code ?? '',
                    name: values.name,
                    description,
                    permissions: values.permissions,
                  },
                }),
              );
            } else if (editing) {
              const id = editing.id;
              await call(() =>
                client.PATCH('/api/admin/v1/roles/{id}', {
                  params: { path: { id } },
                  body: {
                    name: values.name,
                    description,
                    // 超级管理员的权限不能修改，不提交
                    permissions: isSuperAdmin ? undefined : values.permissions,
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
        {editing === 'new' && (
          <ProFormText
            name="code"
            label={t('roles.code')}
            extra={t('roles.codeRule')}
            rules={[
              { required: true, message: t('common.required') },
              { pattern: /^[A-Z][A-Z0-9_]{2,39}$/, message: t('roles.codeRule') },
            ]}
          />
        )}
        <ProFormText
          name="name"
          label={t('roles.name')}
          rules={[{ required: true, message: t('common.required') }, { max: 50 }]}
        />
        <ProFormTextArea
          name="description"
          label={t('roles.description')}
          rules={[{ max: 200 }]}
          fieldProps={{ rows: 2 }}
        />
        {isSuperAdmin && (
          <Alert
            type="info"
            showIcon
            message={t('roles.superAdminLocked')}
            style={{ marginBottom: 16 }}
          />
        )}
        <ProForm.Item name="permissions" label={t('roles.permissions')}>
          <PermissionPicker disabled={isSuperAdmin} />
        </ProForm.Item>
      </ModalForm>
    </PageContainer>
  );
}
