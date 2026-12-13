'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { Empty, ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import { type Credit, CREDIT_ROLE, CREDIT_STATUS, DAY } from '@/lib/records';
import { sectionLabel } from '@/lib/learn';
import { siteHref, useMe } from '@/lib/session';
import { useConfirm } from '@xmarching/community-ui';

/**
 * 署名确认（09 §5.2）：乐团把你写进演职员表后，你选“确认”“不是我”或“有误”。
 * 确认后这条署名进入双方的档案和作品集；经需求单成交核验的会标出来。
 */
export function CreditsView() {
  const { me, loading, error } = useMe();
  const credits = useQuery({
    queryKey: ['my-credits', me?.id],
    queryFn: ({ signal }) =>
      call(() => api.GET('/api/v1/me/credits', { params: { query: { pageSize: 50 } }, signal })),
    enabled: Boolean(me && !error),
    gcTime: 0,
  });
  const items = [...(credits.data?.items ?? [])].sort(
    (a, b) => Number(b.status === 'INVITED') - Number(a.status === 'INVITED'),
  );
  return (
    <main className="pb-10">
      <AppBar title="署名确认" back="/me" />
      {loading ? (
        <Skeleton />
      ) : error ? (
        <ErrorState error={error} />
      ) : !me ? (
        <LoginCard body="登录后确认别人给你的署名。" />
      ) : credits.isPending ? (
        <Skeleton rows={3} />
      ) : credits.isError ? (
        <ErrorState error={credits.error} retry={() => void credits.refetch()} />
      ) : !items.length ? (
        <Empty
          title="还没有署名"
          body="乐团把你写进节目的演职员表后，会在这里请你确认。确认后署名进入你的履历和作品集。"
        />
      ) : (
        <ul className="space-y-2 px-4 pt-4">
          {items.map((c) => {
            const show = c.show;
            return (
              <li key={c.id} className="card-flat px-4 py-3">
                <p className="font-semibold leading-snug">
                  {show ? (
                    show.public ? (
                      // 节目页在官网，整页跳转
                      <a
                        href={siteHref(`/shows/${show.slug}`)}
                        className="text-navy underline underline-offset-4"
                      >
                        《{show.title}》
                      </a>
                    ) : (
                      `《${show.title}》`
                    )
                  ) : (
                    '节目信息暂缺'
                  )}
                  <span className="ml-2 text-sm font-normal text-muted">
                    {CREDIT_ROLE[c.role]}
                    {c.sectionCode && ` · ${sectionLabel(c.sectionCode)}`}
                    {c.roleNote && ` · ${c.roleNote}`}
                  </span>
                </p>
                {show && (
                  <p className="mt-0.5 text-xs text-muted">
                    {show.teamName}
                    {show.seasonYear ? ` · ${show.seasonYear} 赛季` : ''}
                    {!show.public && ' · 节目还没公开'}
                  </p>
                )}
                <p className="mt-1 text-xs">
                  <span
                    className={
                      c.status === 'INVITED' ? 'font-semibold text-teng-text' : 'text-muted'
                    }
                  >
                    {CREDIT_STATUS[c.status]}
                  </span>
                  {c.initiatedBy === 'DEAL' && (
                    <span className="ml-2 text-lv-deep">经成交核验</span>
                  )}
                  {c.confirmedAt && (
                    <span className="ml-2 text-faint">
                      {DAY.format(new Date(c.confirmedAt))} 确认
                    </span>
                  )}
                </p>
                {c.status === 'INVITED' && <Decide key={me.id} credit={c} userId={me.id} />}
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}

type Action = 'confirm' | 'reject' | 'dispute';

function Decide({ credit, userId }: { credit: Credit; userId: string }) {
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const [disputing, setDisputing] = useState(false);
  const [reason, setReason] = useState('');
  const decide = useMutation({
    mutationFn: ({ action, reason }: { action: Action; reason: string }) => {
      const init = {
        params: { path: { id: credit.id }, header: { 'Idempotency-Key': idempotencyKey() } },
        body: { reason },
      };
      return call(() =>
        action === 'confirm'
          ? api.POST('/api/v1/credits/{id}/confirm', init)
          : action === 'reject'
            ? api.POST('/api/v1/credits/{id}/reject', init)
            : api.POST('/api/v1/credits/{id}/dispute', init),
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['my-credits', userId] });
      void queryClient.invalidateQueries({ queryKey: ['resume', userId] });
    },
  });
  return (
    <div className="mt-2">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={decide.isPending}
          onClick={() => decide.mutate({ action: 'confirm', reason: '' })}
          className="btn btn-flag btn-sm"
        >
          确认
        </button>
        <button
          type="button"
          disabled={decide.isPending}
          onClick={() => setDisputing((v) => !v)}
          className="btn btn-ghost btn-sm"
        >
          有误
        </button>
        <button
          type="button"
          disabled={decide.isPending}
          onClick={async () => {
            if (
              await confirm({
                title: '确定这条署名不是你？',
                body: '乐团会收到通知。',
                confirmText: '不是我',
              })
            )
              decide.mutate({ action: 'reject', reason: '不是我' });
          }}
          className="h-9 px-2 text-sm text-muted"
        >
          不是我
        </button>
      </div>
      {disputing && (
        <form
          className="mt-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (reason.trim()) decide.mutate({ action: 'dispute', reason: reason.trim() });
          }}
        >
          <textarea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            rows={2}
            maxLength={500}
            placeholder="哪里有误？例如：角色应为编曲，或年份不对。"
            className="block w-full rounded-[3px] bg-surface px-3 py-2 text-base"
          />
          <button
            type="submit"
            disabled={!reason.trim() || decide.isPending}
            className="btn btn-ghost btn-sm mt-2"
          >
            告诉乐团
          </button>
        </form>
      )}
      {decide.isError && <p className="mt-2 text-sm text-zhu">{errorText(decide.error)}</p>}
    </div>
  );
}
