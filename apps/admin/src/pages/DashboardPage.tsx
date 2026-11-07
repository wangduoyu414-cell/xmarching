import {
  CheckCircleFilled,
  ClockCircleOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons';
import { PageContainer } from '@ant-design/pro-components';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Card, Col, List, Row, Space, Statistic, Tag, Typography } from 'antd';
import { Link } from 'react-router';
import { call, client } from '../api';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { MENU, menuLeaves, visibleMenu } from '../menu';

/**
 * 工作台：待办（只列已经有处理页面的事项）、账号状态和各模块页面的进度。
 * 待办数来自 GET /dashboard；其他事项在对应管理页面做好后再加入口。
 */
export function DashboardPage() {
  const { me, can } = useAuth();
  const { t, pick } = useI18n();
  const stats = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => call(() => client.GET('/api/admin/v1/dashboard')),
    enabled: can('dashboard:view'),
  });
  if (!me) return null;
  const todos = [
    can('membership:read') && {
      path: '/members/memberships',
      title: t('dashboard.pendingMemberships'),
      value: stats.data?.memberships.pending,
    },
  ].filter(Boolean) as { path: string; title: string; value?: number }[];
  const modules = menuLeaves(visibleMenu(MENU, can)).filter((node) => node.path !== '/');

  return (
    <PageContainer title={t('dashboard.welcome', { name: me.displayName })}>
      <Row gutter={[16, 16]}>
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
                        valueStyle={todo.value ? { color: '#C8283F' } : undefined}
                      />
                    </Link>
                  </Col>
                ))}
              </Row>
            </Card>
          </Col>
        )}
        <Col xs={24} lg={16}>
          <Card title={t('dashboard.modules')}>
            <Typography.Paragraph type="secondary">
              {t('dashboard.modulesHint')}
            </Typography.Paragraph>
            <List
              grid={{ gutter: 12, xs: 1, sm: 2, md: 3 }}
              dataSource={modules}
              renderItem={(node) => (
                <List.Item>
                  <Link to={node.path} style={{ display: 'block' }}>
                    <Card size="small" hoverable>
                      <Space direction="vertical" size={4}>
                        <Typography.Text strong>{pick(node.name)}</Typography.Text>
                        {node.phase ? (
                          <Tag icon={<ClockCircleOutlined />}>
                            {t('dashboard.waiting', { phase: node.phase })}
                          </Tag>
                        ) : (
                          <Tag color="success" icon={<CheckCircleFilled />}>
                            {t('dashboard.ready')}
                          </Tag>
                        )}
                      </Space>
                    </Card>
                  </Link>
                </List.Item>
              )}
            />
          </Card>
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
