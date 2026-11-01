import { Alert, App, Button, Form, Input, Typography } from 'antd';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { call, client } from '../api';
import { useAuth } from '../auth';
import { LogoMark } from '../components/Logo';
import { useApiErrorHandler } from '../errors';
import { useI18n } from '../i18n';
import { PasswordFields, type PasswordValues } from './PasswordFields';
import './auth-pages.css';

/** 首次登录或密码被重置后必须先改密码（04 文档 §21） */
export function ChangePasswordPage() {
  const { me, setMe, logout } = useAuth();
  const { t } = useI18n();
  const { message } = App.useApp();
  const handleError = useApiErrorHandler();
  const navigate = useNavigate();
  const [form] = Form.useForm<PasswordValues>();
  const [submitting, setSubmitting] = useState(false);
  useEffect(() => {
    document.title = `${t('password.title')} - ${t('app.title')}`;
  }, [t]);

  const submit = async ({ oldPassword, newPassword }: PasswordValues) => {
    setSubmitting(true);
    try {
      await call(() =>
        client.PUT('/api/admin/v1/auth/password', { body: { oldPassword, newPassword } }),
      );
      message.success(t('password.changed'));
      setMe(await call(() => client.GET('/api/admin/v1/auth/me')));
      navigate('/', { replace: true });
    } catch (error) {
      handleError(error, form);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page" style={{ gridTemplateColumns: '1fr' }}>
      <main className="auth-panel">
        <div className="auth-card">
          <div className="auth-card-head">
            <LogoMark size={32} />
            <Typography.Title level={3}>{t('password.title')}</Typography.Title>
          </div>
          {me?.mustChangePassword && (
            <Alert
              type="warning"
              showIcon
              message={t('password.forcedHint')}
              style={{ marginBottom: 24 }}
            />
          )}
          <Form form={form} layout="vertical" onFinish={submit} requiredMark={false}>
            <Form.Item
              name="oldPassword"
              label={t('password.old')}
              rules={[{ required: true, message: t('common.required') }]}
            >
              <Input.Password autoComplete="current-password" />
            </Form.Item>
            <PasswordFields />
            <Button type="primary" htmlType="submit" block size="large" loading={submitting}>
              {t('password.submit')}
            </Button>
            <Button
              type="link"
              block
              style={{ marginTop: 8 }}
              onClick={async () => {
                await logout();
                navigate('/login', { replace: true });
              }}
            >
              {t('common.logout')}
            </Button>
          </Form>
        </div>
      </main>
    </div>
  );
}
