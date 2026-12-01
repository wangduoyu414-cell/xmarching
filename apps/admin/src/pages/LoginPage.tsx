import { LockOutlined, UserOutlined } from '@ant-design/icons';
import { Alert, App, Button, Form, Input, Typography } from 'antd';
import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { call, client, type AdminMe } from '../api';
import { useAuth } from '../auth';
import { CaptchaUnavailableError, getCaptchaTicket } from '../captcha';
import { LogoMark } from '../components/Logo';
import { WEB_ORIGIN } from '../config';
import { useApiErrorHandler } from '../errors';
import { useI18n } from '../i18n';
import './auth-pages.css';

interface Credentials {
  username: string;
  password: string;
}

/** 只允许跳回站内地址，防止 ?from= 被用来跳到外部网站 */
function safeRedirect(from: string | null): string {
  return from && from.startsWith('/') && !from.startsWith('//') ? from : '/';
}

export function LoginPage() {
  const { me, setMe } = useAuth();
  const { t } = useI18n();
  const { message } = App.useApp();
  const handleError = useApiErrorHandler();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [mfaTicket, setMfaTicket] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [form] = Form.useForm<Credentials>();
  const [mfaForm] = Form.useForm<{ code: string }>();
  const target = safeRedirect(params.get('from'));
  useEffect(() => {
    document.title = t('app.title');
  }, [t]);

  if (me) return <Navigate to={me.mustChangePassword ? '/change-password' : target} replace />;

  const signedIn = (admin: AdminMe) => {
    setMe(admin);
    navigate(admin.mustChangePassword ? '/change-password' : target, { replace: true });
  };

  const login = async (values: Credentials) => {
    setSubmitting(true);
    try {
      const captchaTicket = await getCaptchaTicket();
      const result = await call(() =>
        client.POST('/api/admin/v1/auth/login', { body: { ...values, captchaTicket } }),
      );
      if ('mfaRequired' in result) setMfaTicket(result.mfaTicket);
      else signedIn(result.admin);
    } catch (error) {
      if (error instanceof CaptchaUnavailableError) message.error(t('login.captchaUnavailable'));
      else handleError(error, form);
    } finally {
      setSubmitting(false);
    }
  };

  const verify = async ({ code }: { code: string }) => {
    if (!mfaTicket) return;
    setSubmitting(true);
    try {
      const result = await call(() =>
        client.POST('/api/admin/v1/auth/login/mfa', { body: { mfaTicket, code } }),
      );
      signedIn(result.admin);
    } catch (error) {
      handleError(error, mfaForm);
      mfaForm.resetFields();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <aside className="auth-brand">
        <LogoMark size={44} color="#ffffff1f" />
        <div>
          <Typography.Title level={2} className="auth-brand-title">
            xmarching
          </Typography.Title>
          <Typography.Paragraph className="auth-brand-subtitle">
            {t('app.subtitle')}
          </Typography.Paragraph>
        </div>
        <span className="auth-brand-line" />
      </aside>
      <main className="auth-panel">
        <div className="auth-card">
          <div className="auth-card-head">
            <LogoMark size={32} />
            <Typography.Title level={3}>
              {mfaTicket ? t('login.mfaTitle') : t('login.title')}
            </Typography.Title>
          </div>
          {mfaTicket ? (
            <Form form={mfaForm} layout="vertical" onFinish={verify} requiredMark={false}>
              <Alert
                type="info"
                showIcon
                message={t('login.mfaHint')}
                style={{ marginBottom: 24 }}
              />
              <Form.Item
                name="code"
                rules={[{ required: true, pattern: /^\d{6}$/, message: t('mfa.codeInvalid') }]}
              >
                <Input.OTP length={6} size="large" autoFocus />
              </Form.Item>
              <Button type="primary" htmlType="submit" size="large" block loading={submitting}>
                {t('login.mfaSubmit')}
              </Button>
              <Button type="link" block onClick={() => setMfaTicket(null)} style={{ marginTop: 8 }}>
                {t('login.mfaBack')}
              </Button>
            </Form>
          ) : (
            <Form form={form} layout="vertical" onFinish={login} requiredMark={false}>
              <Form.Item
                name="username"
                label={t('login.username')}
                rules={[{ required: true, message: t('login.usernameRequired') }]}
              >
                <Input prefix={<UserOutlined />} size="large" autoComplete="username" autoFocus />
              </Form.Item>
              <Form.Item
                name="password"
                label={t('login.password')}
                rules={[{ required: true, message: t('login.passwordRequired') }]}
              >
                <Input.Password
                  prefix={<LockOutlined />}
                  size="large"
                  autoComplete="current-password"
                />
              </Form.Item>
              <Button type="primary" htmlType="submit" size="large" block loading={submitting}>
                {t('login.submit')}
              </Button>
              <div
                style={{
                  marginTop: 18,
                  paddingTop: 14,
                  borderTop: '1px solid #eef2f6',
                  display: 'flex',
                  justifyContent: 'center',
                  gap: 16,
                  fontSize: 13,
                }}
              >
                <a href={`${WEB_ORIGIN}/zh-cn`}>{t('common.viewSite')}</a>
                <span style={{ color: '#cbd5e1' }}>·</span>
                <a href={`${WEB_ORIGIN}/learn`}>{t('common.viewAcademy')}</a>
              </div>
            </Form>
          )}
        </div>
      </main>
    </div>
  );
}
