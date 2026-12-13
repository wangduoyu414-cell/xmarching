import { useExchangeRates } from '../exchange-rates';
import { SafetyCertificateOutlined } from '@ant-design/icons';
import { PageContainer } from '@ant-design/pro-components';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Card, Col, Row, Space, Statistic, Tag, theme as antdTheme } from 'antd';
import { Link } from 'react-router';
import { call, client } from '../api';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { FunctionGuide } from './FunctionGuide';

/**
 * 工作台：待办（只列已经有处理页面的事项）、账号状态和按权限筛选的功能导览。
 * 待办数来自 GET /dashboard；其他事项在对应管理页面做好后再加入口。
 */
export function DashboardPage() {
  const { token } = antdTheme.useToken();
  const { me, can } = useAuth();
  const exchangeRates = useExchangeRates();
  const { t, pick } = useI18n();
  const dashboardAccess = can('dashboard:view');
  const stats = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => call(() => client.GET('/api/admin/v1/dashboard')),
    enabled: dashboardAccess,
  });
  if (!me) return null;
  const todos = [
    dashboardAccess &&
      can('registration:read') && {
        path: '/events/registrations?status=SUBMITTED',
        title: pick(['待审核报名', 'Entries awaiting review']),
        value: stats.data?.registrations.submitted,
      },
    dashboardAccess &&
      can('registration:read') && {
        path: '/events/registrations?status=AWAITING_PAYMENT',
        title: pick(['待收款报名', 'Registration payments due']),
        value: stats.data?.registrations.awaitingPayment,
      },
    dashboardAccess &&
      can('order:read') && {
        path: '/orders?status=PENDING_CONFIRM',
        title: pick(['待确认订单', 'Orders awaiting confirmation']),
        value: stats.data?.orders.pendingConfirm,
      },
    dashboardAccess &&
      can('order:read') && {
        path: '/orders?status=AWAITING_PAYMENT',
        title: pick(['待收款订单', 'Order payments due']),
        value: stats.data?.orders.awaitingPayment,
      },
    dashboardAccess &&
      can('vote:read') && {
        path: '/review/votes?moderation=FLAGGED',
        title: pick(['待复核选票', 'Flagged votes']),
        value: stats.data?.votes.flaggedPending,
      },
    dashboardAccess &&
      can('message:read') && {
        path: '/messages?status=PENDING',
        title: pick(['待回复留言', 'Messages awaiting reply']),
        value: stats.data?.messages.pending,
      },
    dashboardAccess &&
      can('membership:read') && {
        path: '/members/memberships',
        title: t('dashboard.pendingMemberships'),
        value: stats.data?.memberships.pending,
      },
  ].filter(Boolean) as { path: string; title: string; value?: number }[];

  return (
    <PageContainer title={t('dashboard.welcome', { name: me.displayName })}>
      <Row gutter={[16, 16]}>
        {stats.isError && (
          <Col span={24}>
            <Alert type="error" message={stats.error.message} />
          </Col>
        )}
        {exchangeRates && can('setting:read') && stats.data?.fx?.stale && (
          <Col span={24}>
            <Alert
              type="warning"
              message={
                <Link to="/settings/currencies">
                  {pick(['汇率需要更新', 'Exchange rates need updating'])}
                </Link>
              }
            />
          </Col>
        )}
        {todos.length > 0 && (
          <Col span={24}>
            <Card title={t('dashboard.todo')}>
              <Row gutter={[16, 16]}>
                {todos.map((todo) => (
                  <Col key={todo.path} xs={12} md={6}>
                    <Link to={todo.path}>
                      <Statistic
                        title={todo.title}
                        value={todo.value ?? '—'}
                        loading={stats.isLoading}
                        valueStyle={todo.value ? { color: token.colorError } : undefined}
                      />
                    </Link>
                  </Col>
                ))}
              </Row>
            </Card>
          </Col>
        )}
        <Col xs={24} lg={16}>
          <FunctionGuide can={can} />
        </Col>
        <Col xs={24} lg={8}>
          <Space direction="vertical" size={16} style={{ width: '100%' }}>
            <Card title={t('dashboard.roles')}>
              <Space wrap>
                {me.roles.map((role) => (
                  <Tag key={role.code} color="blue">
                    {role.name}
                  </Tag>
                ))}
              </Space>
            </Card>
            <Card title={t('common.accountSecurity')}>
              <Alert
                type={me.totpEnabled ? 'success' : 'warning'}
                showIcon
                icon={<SafetyCertificateOutlined />}
                message={me.totpEnabled ? t('dashboard.mfaOn') : t('dashboard.mfaOff')}
                description={
                  !me.totpEnabled && (
                    <Link to="/account/security">
                      <Button size="small" type="primary" style={{ marginTop: 4 }}>
                        {t('dashboard.goSecurity')}
                      </Button>
                    </Link>
                  )
                }
              />
            </Card>
          </Space>
        </Col>
      </Row>
    </PageContainer>
  );
}
