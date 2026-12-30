import { useMutation, useQuery } from '@tanstack/react-query';
import { Alert, Button, Space } from 'antd';
import { useApiErrorHandler } from '../errors';
import { useI18n } from '../i18n';
import { request } from '../management/model';

interface Issue {
  articleId: string;
  version: number;
  attempts: number;
}
export function ArticleSyncIssues({ owner }: { owner: string }) {
  const { pick } = useI18n(),
    error = useApiErrorHandler();
  const issues = useQuery({
    queryKey: ['article-sync', owner],
    queryFn: () => request<Issue[]>('get', 'articles/sync-issues'),
    retry: false,
  });
  const retry = useMutation({
    mutationFn: ({ articleId, version }: Issue) =>
      request('post', 'articles/{id}/sync-issues/{version}', {
        keys: { id: articleId, version },
        body: {},
      }),
    onSettled: () => issues.refetch(),
    onError: (e) => error(e),
  });
  if (!issues.data?.length) return null;
  return (
    <Alert
      type="warning"
      showIcon
      message={pick(['文章同步待补办', 'Article updates pending'])}
      description={
        <Space direction="vertical">
          <span>
            {pick([
              '将按最新公开状态刷新网页和检索，保留原发布记录。',
              'Refresh the website and search from the current public version.',
            ])}
          </span>
          {issues.data.map((item) => (
            <Space wrap key={item.articleId + item.version}>
              <span style={{ overflowWrap: 'anywhere' }}>
                {item.articleId} · v{item.version}
              </span>
              <Button
                loading={retry.isPending && retry.variables === item}
                disabled={retry.isPending}
                onClick={() => retry.mutate(item)}
              >
                {pick(['重新同步', 'Retry sync'])}
              </Button>
            </Space>
          ))}
        </Space>
      }
    />
  );
}
