'use client';
import { useQuery } from '@tanstack/react-query';
import { intakeBlock, type IntakeIntent } from '@xmarching/api-types';
import { useTranslations } from 'next-intl';
import { api, call } from '@/lib/client';
import { useMe } from '@/lib/session';

export function useIntake(intent: IntakeIntent) {
  const { me } = useMe();
  const query = useQuery({
    queryKey: ['intake', me?.id ?? null],
    queryFn: () => call(() => api.GET('/api/v1/intake', { cache: 'no-store' })),
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: 'always',
  });
  return {
    block: intakeBlock(query.isError ? undefined : query.data, intent),
    retry: () => void query.refetch(),
  };
}

export function IntakeNotice({ state }: { state: ReturnType<typeof useIntake> }) {
  const t = useTranslations('intake');
  if (!state.block) return null;
  return (
    <p
      className="rounded-[4px] border border-line bg-surface px-4 py-3 text-sm text-muted"
      role="status"
    >
      {t(state.block)}{' '}
      <button
        type="button"
        className="min-h-10 font-semibold text-navy underline"
        onClick={state.retry}
      >
        {t('retry')}
      </button>
    </p>
  );
}
