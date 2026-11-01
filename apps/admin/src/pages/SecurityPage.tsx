import { PageContainer } from '@ant-design/pro-components';
import {
  Alert,
  App,
  Badge,
  Button,
  Card,
  Col,
  Form,
  Input,
  QRCode,
  Row,
  Space,
  Typography,
} from 'antd';
import { useState } from 'react';
import { call, client } from '../api';
import { useAuth } from '../auth';
import { useApiErrorHandler } from '../errors';
import { useI18n } from '../i18n';
import { PasswordFields, type PasswordValues } from './PasswordFields';

/** 账号安全：修改密码、二次验证（03 文档 §3.4 登录与账号安全） */
export function SecurityPage() {
  const { t } = useI18n();
  return (
    <PageContainer title={t('common.accountSecurity')}>
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={12}>
          <ChangePasswordCard />
        </Col>
        <Col xs={24} lg={12}>
          <TwoFactorCard />
        </Col>
      </Row>
    </PageContainer>
  );
}

function ChangePasswordCard() {
  const { t } = useI18n();
  const { message } = App.useApp();
  const handleError = useApiErrorHandler();
  const [form] = Form.useForm<PasswordValues>();
  const [submitting, setSubmitting] = useState(false);

  const submit = async ({ oldPassword, newPassword }: PasswordValues) => {
    setSubmitting(true);
    try {
      await call(() =>
        client.PUT('/api/admin/v1/auth/password', { body: { oldPassword, newPassword } }),
      );
      message.success(t('password.changed'));
      form.resetFields();
    } catch (error) {
      handleError(error, form);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card title={t('password.title')}>
      <Form
        form={form}
        layout="vertical"
        onFinish={submit}
        requiredMark={false}
        style={{ maxWidth: 420 }}
      >
        <Form.Item
          name="oldPassword"
          label={t('password.old')}
          rules={[{ required: true, message: t('common.required') }]}
        >
          <Input.Password autoComplete="current-password" />
        </Form.Item>
        <PasswordFields />
        <Button type="primary" htmlType="submit" loading={submitting}>
          {t('password.submit')}
        </Button>
      </Form>
    </Card>
  );
}

function TwoFactorCard() {
  const { me, setMe } = useAuth();
  const { t } = useI18n();
  const { message } = App.useApp();
  const handleError = useApiErrorHandler();
  const [setup, setSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [disabling, setDisabling] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form] = Form.useForm<{ code: string }>();
  if (!me) return null;

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      handleError(error, form);
    } finally {
      setBusy(false);
    }
  };

  const startSetup = () =>
    run(async () => setSetup(await call(() => client.POST('/api/admin/v1/auth/2fa/setup'))));

  const confirm = ({ code }: { code: string }) =>
    run(async () => {
      const path = disabling ? '/api/admin/v1/auth/2fa/disable' : '/api/admin/v1/auth/2fa/enable';
      await call(() => client.POST(path, { body: { code } }));
      message.success(disabling ? t('mfa.disabledDone') : t('mfa.enabledDone'));
      setSetup(null);
      setDisabling(false);
      form.resetFields();
      setMe(await call(() => client.GET('/api/admin/v1/auth/me')));
    });

  const codeForm = (
    <Form form={form} layout="inline" onFinish={confirm} style={{ marginTop: 16 }}>
      <Form.Item
        name="code"
        rules={[{ required: true, pattern: /^\d{6}$/, message: t('mfa.codeInvalid') }]}
      >
        <Input.OTP length={6} />
      </Form.Item>
      <Space>
        <Button type="primary" htmlType="submit" loading={busy} danger={disabling}>
          {disabling ? t('mfa.disable') : t('mfa.enable')}
        </Button>
        <Button
          onClick={() => {
            setSetup(null);
            setDisabling(false);
            form.resetFields();
          }}
        >
          {t('common.cancel')}
        </Button>
      </Space>
    </Form>
  );

  return (
    <Card
      title={t('mfa.title')}
      extra={
        <Badge
          status={me.totpEnabled ? 'success' : 'default'}
          text={me.totpEnabled ? t('mfa.on') : t('mfa.off')}
        />
      }
    >
      {!me.totpEnabled && !setup && (
        <>
          <Alert type="info" showIcon message={t('mfa.recommend')} style={{ marginBottom: 16 }} />
          <Button type="primary" onClick={startSetup} loading={busy}>
            {t('mfa.enable')}
          </Button>
        </>
      )}
      {setup && (
        <>
          <Typography.Paragraph>{t('mfa.scan')}</Typography.Paragraph>
          <Space align="start" size={24} wrap>
            <QRCode value={setup.otpauthUrl} size={168} bordered />
            <div>
              <Typography.Text type="secondary">{t('mfa.secret')}</Typography.Text>
              <Typography.Paragraph copyable code style={{ wordBreak: 'break-all', marginTop: 4 }}>
                {setup.secret}
              </Typography.Paragraph>
            </div>
          </Space>
          {codeForm}
        </>
      )}
      {me.totpEnabled && !disabling && (
        <Button danger onClick={() => setDisabling(true)}>
          {t('mfa.disable')}
        </Button>
      )}
      {me.totpEnabled && disabling && (
        <>
          <Typography.Paragraph>{t('mfa.disableHint')}</Typography.Paragraph>
          {codeForm}
        </>
      )}
    </Card>
  );
}
