import { Alert, Button, Spin } from 'antd';
import { lazyComponent } from '../components/lazyComponent';
import { useI18n } from '../i18n';

function Pending() {
  const { pick } = useI18n();
  return (
    <div role="status" style={{ paddingBlock: 16 }}>
      <Spin size="small" /> {pick(['正在加载编辑器…', 'Loading editor…'])}
    </div>
  );
}

function Failure({ retry }: { retry: () => void }) {
  const { pick } = useI18n();
  return (
    <Alert
      type="warning"
      showIcon
      message={pick([
        '编辑器加载失败，当前内容已保留。',
        'Editor unavailable. Your content is preserved.',
      ])}
      action={
        <Button htmlType="button" onClick={retry}>
          {pick(['重试', 'Retry'])}
        </Button>
      }
    />
  );
}

// The form owns the HTML and language selection throughout loading and retries.
export const RichTextEditor = lazyComponent(
  () => import('./RichTextEditor').then((m) => m.RichTextEditor),
  Pending,
  Failure,
);
