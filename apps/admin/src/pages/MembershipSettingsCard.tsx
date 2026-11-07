import { ProForm, ProFormDigit, ProFormSelect } from '@ant-design/pro-components';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Schemas } from '@xmarching/api-types';
import { App, Card, Skeleton } from 'antd';
import { call, client, type MembershipLevel } from '../api';
import { useAuth } from '../auth';
import { pickText, useContentLocales, type LText } from '../content/content';
import { useApiErrorHandler } from '../errors';
import { useI18n } from '../i18n';

type MembershipSetting = Schemas['MembershipSettingDto'];
const KEY = 'membership.config';
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * 会员设置（站点配置 membership.config）：默认等级、到期提醒提前天数、待审通知收件邮箱。
 * 只编辑这一个配置项，按它自己的字段渲染（后端执行说明：不做任意 JSON 的万能配置）。
 */
export function MembershipSettingsCard({ levels }: { levels: MembershipLevel[] }) {
  const { t } = useI18n();
  const { can } = useAuth();
  const { message } = App.useApp();
  const handleError = useApiErrorHandler();
  const queryClient = useQueryClient();
  const { defaultLocale } = useContentLocales();
  const setting = useQuery({
    queryKey: ['setting', KEY],
    queryFn: () =>
      call(() => client.GET('/api/admin/v1/settings/{key}', { params: { path: { key: KEY } } })),
    enabled: can('setting:read'),
  });
  if (!can('setting:read')) return null;
  const value = setting.data?.value as MembershipSetting | undefined;

  return (
    <Card title={t('levels.settings')} style={{ marginBottom: 16 }}>
      {!setting.data || !value ? (
        <Skeleton active paragraph={{ rows: 2 }} />
      ) : (
        <ProForm<MembershipSetting>
          key={setting.data.version}
          layout="horizontal"
          labelCol={{ flex: '160px' }}
          disabled={!can('setting:write')}
          initialValues={value}
          submitter={
            can('setting:write')
              ? { searchConfig: { submitText: t('common.save') }, resetButtonProps: false }
              : false
          }
          onFinish={async (values) => {
            try {
              const saved = await call(() =>
                client.PUT('/api/admin/v1/settings/{key}', {
                  params: { path: { key: KEY } },
                  body: {
                    version: setting.data.version,
                    value: {
                      defaultLevelCode: values.defaultLevelCode,
                      expiryReminderDays: values.expiryReminderDays,
                      adminNotifyEmails: (values.adminNotifyEmails ?? []).map((email) =>
                        email.trim(),
                      ),
                    },
                  },
                }),
              );
              queryClient.setQueryData(['setting', KEY], saved);
              message.success(t('common.saved'));
              return true;
            } catch (error) {
              handleError(error);
              return false;
            }
          }}
        >
          <ProFormSelect
            name="defaultLevelCode"
            label={t('levels.defaultLevel')}
            extra={t('levels.defaultLevelHint')}
            width="md"
            options={levels
              .filter((level) => level.enabled)
              .map((level) => ({
                value: level.code,
                label: pickText(level.name as LText, defaultLocale),
              }))}
            rules={[{ required: true, message: t('common.required') }]}
          />
          <ProFormDigit
            name="expiryReminderDays"
            label={t('levels.reminderDays')}
            extra={t('levels.reminderDaysHint')}
            width="xs"
            min={1}
            max={365}
            fieldProps={{ precision: 0 }}
            rules={[{ required: true, message: t('common.required') }]}
          />
          <ProFormSelect
            name="adminNotifyEmails"
            label={t('levels.notifyEmails')}
            extra={t('levels.notifyEmailsHint')}
            mode="tags"
            width="lg"
            fieldProps={{
              open: false,
              tokenSeparators: [',', '，', ' '],
              placeholder: t('levels.notifyEmailsPlaceholder'),
            }}
            rules={[
              {
                validator: async (_, emails?: string[]) => {
                  if ((emails ?? []).some((email) => !EMAIL.test(email.trim())))
                    throw new Error(t('levels.invalidEmail'));
                },
              },
            ]}
          />
        </ProForm>
      )}
    </Card>
  );
}
