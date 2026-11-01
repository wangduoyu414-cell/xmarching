import { ClockCircleOutlined } from '@ant-design/icons';
import { PageContainer } from '@ant-design/pro-components';
import { Button, Result } from 'antd';
import { Link } from 'react-router';
import { useI18n } from '../i18n';
import type { MenuNode } from '../menu';

/** 后端接口还没完成的模块 */
export function ComingSoonPage({ node }: { node: MenuNode }) {
  const { t, pick } = useI18n();
  const name = pick(node.name);
  return (
    <PageContainer title={name}>
      <Result
        icon={<ClockCircleOutlined style={{ color: '#1F4B6E' }} />}
        title={t('soon.title', { name })}
        subTitle={t('soon.desc', { phase: node.phase ?? '' })}
        extra={
          <Link to="/">
            <Button>{t('common.backHome')}</Button>
          </Link>
        }
      />
    </PageContainer>
  );
}

export function NotFoundPage() {
  const { t } = useI18n();
  return (
    <Result
      status="404"
      title={t('notFound.title')}
      extra={
        <Link to="/">
          <Button type="primary">{t('common.backHome')}</Button>
        </Link>
      }
    />
  );
}
