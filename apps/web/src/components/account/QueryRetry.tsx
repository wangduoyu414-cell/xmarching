'use client';

import { useTranslations } from 'next-intl';
import { Alert, Button } from '../ui/form';
import { useErrorText } from './errors';

type RetryableQuery = { error: unknown; isFetching: boolean; refetch: () => Promise<unknown> };

export function QueryRetry({ query }: { query: RetryableQuery }) {
  const pages = useTranslations('pages');
  const describe = useErrorText();
  return (
    <Alert tone="error">
      <span className="flex flex-wrap items-center justify-between gap-3 [overflow-wrap:anywhere]">
        {describe(query.error)}
        <Button variant="outline" loading={query.isFetching} onClick={() => void query.refetch()}>
          {pages('retry')}
        </Button>
      </span>
    </Alert>
  );
}
