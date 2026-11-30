'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, Download, ExternalLink, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { Empty, ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import { useMe } from '@/lib/session';
import type { ResponseData } from '@xmarching/api-types';

type Poster = ResponseData<'/api/v1/me/alumni/{id}/poster', 'post'>;

const DAY_FMT = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  timeZone: 'Asia/Shanghai',
});

/**
 * 我的毕业“最后一场”与校友（WP4.3）：
 * 查看毕业记录、生成私密纪念海报、自愿订阅原团每周机会与查看校友机会。
 */
export function AlumniView() {
  const { me, loading } = useMe();
  const queryClient = useQueryClient();
  const [posters, setPosters] = useState<Record<string, Poster>>({});

  const records = useQuery({
    queryKey: ['my-alumni'],
    queryFn: () =>
      call(() => api.GET('/api/v1/me/alumni', { params: { query: { pageSize: 50 } } })),
    enabled: Boolean(me),
  });

  const pref = useQuery({
    queryKey: ['alumni-pref'],
    queryFn: () => call(() => api.GET('/api/v1/me/alumni/preferences')),
    enabled: Boolean(me),
    retry: false,
  });

  const opps = useQuery({
    queryKey: ['alumni-opportunities'],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/me/alumni/opportunities', { params: { query: { pageSize: 20 } } }),
      ),
    enabled: Boolean(me),
    retry: false,
  });

  const makePoster = useMutation({
    mutationFn: (id: string) =>
      call(() =>
        api.POST('/api/v1/me/alumni/{id}/poster', {
          params: { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { lang: 'zh-CN' },
        }),
      ),
    onSuccess: (data, id) => {
      setPosters((prev) => ({ ...prev, [id]: data }));
    },
  });

  const togglePref = useMutation({
    mutationFn: (next: boolean) =>
      call(() =>
        api.PATCH('/api/v1/me/alumni/preferences', {
          params: { header: { 'Idempotency-Key': idempotencyKey() } },
          body: { opportunityDigest: next, version: pref.data?.version ?? 0 },
        }),
      ),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['alumni-pref'] }),
  });

  if (loading) return <Skeleton rows={3} />;
  if (!me) {
    return (
      <main>
        <AppBar title="毕业与校友" back="/me" />
        <LoginCard body="登录后查看毕业纪念记录、生成“最后一场”海报和校友机会。" />
      </main>
    );
  }

  const items = records.data?.items ?? [];

  return (
    <main className="pb-10">
      <AppBar title="毕业与校友" back="/me" />
      <div className="space-y-6 px-4 pt-4">
        <section>
          <h2 className="title text-[1.0625rem]">我的毕业记录</h2>
          {records.isPending ? (
            <Skeleton rows={2} />
          ) : records.isError ? (
            <ErrorState error={records.error} retry={() => void records.refetch()} />
          ) : items.length ? (
            <ul className="mt-3 space-y-3">
              {items.map((item) => {
                const poster = posters[item.id];
                return (
                  <li key={item.id} className="card p-4 text-sm">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="title text-base text-navy">{item.teamName}</p>
                        <p className="mt-1 text-xs text-muted">
                          {item.graduatedAt
                            ? `${DAY_FMT.format(new Date(item.graduatedAt))} 毕业`
                            : '已转校友'}
                          {item.lastShowTitle ? ` · 最后一场《${item.lastShowTitle}》` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={makePoster.isPending}
                        onClick={() => makePoster.mutate(item.id)}
                        className="btn btn-flag btn-sm"
                      >
                        <Sparkles aria-hidden="true" className="size-4" />
                        {makePoster.isPending ? '生成中…' : '生成纪念海报'}
                      </button>
                    </div>

                    {poster && (
                      <div className="mt-3 flex flex-wrap items-center gap-3 rounded-[3px] bg-surface px-3 py-2.5 text-xs">
                        <Award aria-hidden="true" className="size-4 text-navy" />
                        <span className="font-num text-muted">核验码：{poster.verifyCode}</span>
                        <a
                          href={poster.downloadPath}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-navy underline underline-offset-2"
                        >
                          <Download aria-hidden="true" className="size-3.5" />
                          下载海报
                        </a>
                        <a
                          href={poster.verifyUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-navy underline underline-offset-2"
                        >
                          核验页
                          <ExternalLink aria-hidden="true" className="size-3.5" />
                        </a>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <Empty
              title="还没有毕业记录"
              body="乐团老师为你办理毕业“最后一场”后，纪念海报和校友机会会出现在这里。"
            />
          )}
          {makePoster.isError && (
            <p className="mt-2 text-sm text-zhu">{errorText(makePoster.error)}</p>
          )}
        </section>

        {items.length > 0 && !me.isMinor && pref.data && (
          <section className="card-flat p-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-semibold text-ink">自愿接收校友每周机会摘要</p>
                <p className="mt-0.5 text-xs text-muted">
                  开启后每周汇总社会团、演出与助教岗位；可随时关闭。
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={pref.data.opportunityDigest}
                disabled={togglePref.isPending}
                onClick={() => togglePref.mutate(!pref.data.opportunityDigest)}
                className={
                  pref.data.opportunityDigest ? 'btn btn-navy btn-sm' : 'btn btn-ghost btn-sm'
                }
              >
                {pref.data.opportunityDigest ? '已开启' : '已关闭'}
              </button>
            </div>
            {togglePref.isError && (
              <p className="mt-2 text-xs text-zhu">{errorText(togglePref.error)}</p>
            )}
          </section>
        )}

        {(opps.data?.items.length ?? 0) > 0 && (
          <section>
            <div className="flex items-center justify-between">
              <h2 className="title text-[1.0625rem]">校友推荐机会</h2>
              <Link href="/opportunities" className="text-sm font-semibold text-navy">
                全部机会
              </Link>
            </div>
            <ul className="mt-2 space-y-2">
              {opps.data!.items.map((o) => (
                <li key={o.id}>
                  <Link
                    href={`/opportunities?opportunityId=${o.id}`}
                    className="card-flat block px-4 py-3 text-sm hover:bg-surface/60"
                  >
                    <p className="font-semibold text-ink">{o.title}</p>
                    <p className="mt-0.5 text-xs text-muted">{o.description.slice(0, 80)}</p>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}
