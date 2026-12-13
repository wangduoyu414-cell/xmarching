'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { SharePosterButton } from '@xmarching/community-ui';
import { Award, Eye } from 'lucide-react';
import { AppBar } from '@/components/AppBar';
import { Empty, ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import { useMe } from '@/lib/session';

type Visibility = 'PRIVATE' | 'TEAM' | 'PUBLIC';

const VISIBILITY_LABEL: Record<Visibility, { label: string; hint: string }> = {
  PRIVATE: { label: '仅自己可见', hint: '默认私密，不对外展示' },
  TEAM: { label: '本团可见', hint: '仅同团成员可见' },
  PUBLIC: { label: '公开可见', hint: '可用于核验页公开展示' },
};

/**
 * 赛后 48 小时参演卡（WP3.7 / FR-57）：
 * 基于已确认署名与已发布的赛后内容包自动发放，无需手动领取。
 * 默认 PRIVATE；可切换可见范围，并基于 card.resultId 生成公开乐团参演记录海报（PARTICIPATION）。
 */
export function ParticipationCardsView() {
  const { me, loading, error } = useMe();
  const queryClient = useQueryClient();

  const cards = useQuery({
    queryKey: ['my-participation-cards', me?.id],
    queryFn: ({ signal }) =>
      call(() =>
        api.GET('/api/v1/me/participation-cards', {
          params: { query: { pageSize: 50, lang: 'zh-CN' } },
          signal,
        }),
      ),
    enabled: Boolean(me && !error),
    gcTime: 0,
  });

  const updateVisibility = useMutation({
    mutationFn: ({
      id,
      version,
      visibility,
    }: {
      id: string;
      version: number;
      visibility: Visibility;
    }) =>
      call(() =>
        api.PATCH('/api/v1/participation-cards/{id}', {
          params: { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { version, visibility },
        }),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['my-participation-cards'] });
      void queryClient.invalidateQueries({ queryKey: ['resume', me?.id] });
      void queryClient.invalidateQueries({ queryKey: ['resume-exports', me?.id] });
    },
  });

  if (loading) return <Skeleton rows={3} />;
  if (error) return <ErrorState error={error} />;
  if (!me) {
    return (
      <main>
        <AppBar title="参演卡" back="/me" />
        <LoginCard body="登录后查看你的赛后参演卡、调整可见范围或生成分享海报。" />
      </main>
    );
  }

  const items = cards.data?.items ?? [];

  return (
    <main className="pb-10">
      <AppBar title="参演卡" back="/me" />
      <div className="space-y-4 px-4 pt-4">
        <p className="text-sm text-muted">
          赛事结束发布内容包后，系统会为已确认署名的参演成员自动发放参演卡（默认仅自己可见）。生成的分享海报展示的是公开乐团参演记录，不会暴露个人私密履历。
        </p>

        {cards.isPending ? (
          <Skeleton rows={3} />
        ) : cards.isError ? (
          <ErrorState error={cards.error} retry={() => void cards.refetch()} />
        ) : items.length ? (
          <ul className="grid gap-4 lg:grid-cols-2">
            {items.map((card) => (
              <li key={card.id} className="card flex flex-col justify-between p-4 text-sm">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-num text-xs font-semibold text-teng-text">
                        {card.year} 赛季 · {card.eventName}
                      </p>
                      <h2 className="title mt-1 text-base text-navy">{card.showTitle}</h2>
                      <p className="mt-0.5 text-xs text-muted">
                        {card.teamName} · {card.role}
                      </p>
                    </div>
                    <Award aria-hidden="true" className="size-5 shrink-0 text-navy" />
                  </div>

                  <div className="mt-4 rounded-[3px] bg-surface px-3 py-2.5">
                    <label className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1 font-semibold text-ink">
                        <Eye aria-hidden="true" className="size-3.5 text-navy" />
                        可见范围
                      </span>
                      <select
                        value={card.visibility}
                        disabled={updateVisibility.isPending}
                        onChange={(e) =>
                          updateVisibility.mutate({
                            id: card.id,
                            version: card.version,
                            visibility: e.target.value as Visibility,
                          })
                        }
                        className="h-8 rounded-[3px] border border-line bg-white px-2 text-xs font-semibold text-ink"
                      >
                        {(Object.keys(VISIBILITY_LABEL) as Visibility[]).map((v) => (
                          <option key={v} value={v}>
                            {VISIBILITY_LABEL[v].label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <p className="mt-1 text-[11px] text-muted">
                      {VISIBILITY_LABEL[card.visibility].hint}
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                  {card.resultId ? (
                    <SharePosterButton
                      targetType="PARTICIPATION_CARD"
                      targetId={card.resultId}
                      template="PARTICIPATION"
                      title={`${card.teamName} · ${card.showTitle}`}
                      authenticated={Boolean(me)}
                      variant="flag"
                      labels={{ button: '生成参演海报' }}
                    />
                  ) : (
                    <span className="text-xs text-muted">成绩记录归档后可生成参演海报</span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <Empty
            title="还没有参演卡"
            body="赛事结束并在官网发布 48 小时内容包后，已确认署名的参演记录会自动出现在这里。"
          />
        )}

        {updateVisibility.isError && (
          <p className="text-sm text-zhu">{errorText(updateVisibility.error)}</p>
        )}
      </div>
    </main>
  );
}
