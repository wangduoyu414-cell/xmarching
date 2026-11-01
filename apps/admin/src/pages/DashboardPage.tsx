import {
  CheckCircleFilled,
  ClockCircleOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons';
import { PageContainer } from '@ant-design/pro-components';
import { Alert, Button, Card, Col, List, Row, Space, Tag, Typography } from 'antd';
import { Link } from 'react-router';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { MENU, menuLeaves, visibleMenu } from '../menu';

/** 工作台。统计数据接口在 P1（GET /dashboard），接入前先显示账号状态和各模块接入进度。 */
export function DashboardPage() {
  const { me, can } = useAuth();
  const { t, pick } = useI18n();
  if (!me) return null;
  const modules = menuLeaves(visibleMenu(MENU, can)).filter((node) => node.path !== '/');

  return (
    <PageContainer title={t('dashboard.welcome', { name: me.displayName })}>
      <Row gutter={[16, 16]}>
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
