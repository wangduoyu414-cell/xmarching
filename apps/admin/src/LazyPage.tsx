import { Button, Result, Space, Spin } from 'antd';
import { Component, lazy, Suspense, useLayoutEffect, useRef, type FunctionComponent } from 'react';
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

class PageImportError extends Error {}

/** Call at module scope. Authentication and permission guards run before the page import. */
export function lazyPage<P extends object>(load: () => Promise<FunctionComponent<P>>) {
  async function importPage(): Promise<{ default: FunctionComponent<P> }> {
    try {
      return { default: await load() };
    } catch (cause) {
      // React.lazy caches a rejected promise. The retry button and the next
      // visit both need a new lazy object; successful pages stay cached.
      Page = lazy(importPage);
      throw new PageImportError('Page import failed', { cause });
    }
  }

  let Page = lazy(importPage);
  return class LazyPage extends Component<P, { failed: boolean; active: typeof Page }> {
    state = { failed: false, active: Page };
    static getDerivedStateFromError(error: unknown) {
      if (!(error instanceof PageImportError)) throw error;
      return { failed: true };
    }
    render() {
      if (this.state.failed)
        return <PageFailure retry={() => this.setState({ failed: false, active: Page })} />;
      const Current = this.state.active;
      return (
        <Suspense fallback={<LoadingPage />}>
          <Current {...this.props} />
        </Suspense>
      );
    }
  };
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
