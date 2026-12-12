import { Button, Result, Space, Spin } from 'antd';
import { useLayoutEffect, useRef, type FunctionComponent } from 'react';
import { lazyComponent } from './components/lazyComponent';
import { useLocation, useNavigationType } from 'react-router';
import { useI18n } from './i18n';

function LoadingPage() {
  const { pick } = useI18n();
  return (
    <div role="status" style={{ display: 'grid', placeItems: 'center', minHeight: '32vh' }}>
      <Space>
        <Spin />
        {pick(['正在加载页面…', 'Loading page…'])}
      </Space>
    </div>
  );
}

function PageFailure({ retry }: { retry: () => void }) {
  const { pick } = useI18n();
  return (
    <div role="alert">
      <Result
        status="warning"
        title={pick(['页面加载失败', 'Unable to load this page'])}
        subTitle={pick([
          '请检查网络后重试。如果后台刚刚更新，请刷新页面。',
          'Check your connection and try again. Reload the page if the admin site was just updated.',
        ])}
        extra={[
          <Button key="retry" type="primary" onClick={retry}>
            {pick(['重试', 'Retry'])}
          </Button>,
          <Button key="reload" onClick={() => window.location.reload()}>
            {pick(['刷新页面', 'Reload page'])}
          </Button>,
        ]}
      />
    </div>
  );
}

/** Only rendered after the route's authentication and permission checks. */
export function lazyPage<P extends object>(load: () => Promise<FunctionComponent<P>>) {
  return lazyComponent(load, LoadingPage, PageFailure);
}

export function shouldResetScroll(previous: string, next: string, hash: string, action: string) {
  return previous !== next && !hash && action !== 'POP';
}

/** Keep position while filtering or going back; start a different page at its heading. */
export function RouteScroll() {
  const { pathname, hash } = useLocation();
  const action = useNavigationType();
  const previous = useRef(pathname);
  useLayoutEffect(() => {
    if (shouldResetScroll(previous.current, pathname, hash, action)) window.scrollTo(0, 0);
    previous.current = pathname;
  }, [pathname, hash, action]);
  return null;
}
