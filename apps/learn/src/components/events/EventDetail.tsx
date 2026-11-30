'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { AlarmClock, ArrowUpRight, Check, ChevronDown } from 'lucide-react';
import { type CSSProperties, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { Empty, ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import {
  calendarDaysLeft,
  calendarLabel,
  type ChecklistItem,
  deadlineText,
  eventDates,
  REG_STATUS,
  useChecklist,
  useMyEvents,
} from '@/lib/events';
import { useMe } from '@/lib/session';
import { useScopes } from '@/lib/teach';

/** 乐团管理员、教练能改清单的每一项；其他成员只能勾指派给自己的 */
const MANAGER_ROLES = ['TEAM_ADMIN', 'TEAM_COACH'];

/**
 * 一场赛事的“我们要准备什么”：报名状态、下一个截止时间和赛季清单。
 * 有前置项没做完的，先做前置项（后端会挡）；赛事介绍和报名改动在官网。
 */
export function EventDetail({ eventId, teamId }: { eventId: string; teamId: string }) {
  const { me, loading } = useMe();
  const events = useMyEvents(me);
  const scopes = useScopes(me);
  const e = events.data?.items.find((x) => x.id === eventId && x.team.id === teamId);
  const checklist = useChecklist(teamId, e?.checklist?.id);
  const [showDone, setShowDone] = useState(false);

  if (loading || (me && events.isPending)) return <Skeleton rows={4} />;
  if (!me) return <LoginCard body="登录后看乐团的赛事清单。" />;
  if (events.isError)
    return (
      <main>
        <AppBar title="赛事" back="/events" />
        <ErrorState error={events.error} retry={() => void events.refetch()} />
      </main>
    );
  if (!e)
    return (
      <main>
        <AppBar title="赛事" back="/events" />
        <Empty title="没有找到这场赛事" body="可能已经退出这个乐团，或者报名已经撤回。" />
      </main>
    );

  const status = REG_STATUS[e.registration.status];
  const manager = (scopes.data ?? []).some(
    (r) => r.scopeType === 'TEAM' && r.scopeId === teamId && MANAGER_ROLES.includes(r.role),
  );
  const items = checklist.data?.items ?? [];
  const byKey = new Map(items.map((i) => [i.itemKey, i]));
  const open = items
    .filter((i) => i.status === 'TODO' || i.status === 'DOING')
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const closed = items.filter((i) => i.status === 'DONE' || i.status === 'SKIPPED');

  return (
    <main className="pb-8">
      <AppBar title={e.name} back="/events" />
      <section className="bg-white px-4 py-4">
        <p className="flex items-center justify-between gap-3 text-sm text-muted">
          <span className="truncate">{e.team.name}</span>
          {status && (
            <span className="tag shrink-0" style={{ '--tag': status.tone } as CSSProperties}>
              {status.label}
            </span>
          )}
        </p>
        <h2 className="title mt-1 text-xl leading-snug">{e.name}</h2>
        <p className="mt-1 text-sm text-muted">{eventDates(e)}</p>
        {e.nextDeadline && (
          <p className="mt-3 flex items-center gap-1.5 text-sm font-semibold text-zhu">
            <AlarmClock aria-hidden="true" className="size-4 shrink-0" />
            {e.nextDeadline.label} · {deadlineText(e.nextDeadline.at)}
          </p>
        )}
        {/* 赛事介绍、报名在官网（同域另一个应用），整页跳转 */}
        <a
          href={e.webHref}
          className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-navy"
        >
          赛事详情和报名
          <ArrowUpRight aria-hidden="true" className="size-4" />
        </a>
      </section>

      {e.checklist && (
        <section className="pt-4">
          <h2 className="flex items-baseline justify-between px-4">
            <span className="title text-base">赛季清单</span>
            <span className="font-num text-xs text-muted">
              已完成 {e.checklist.completed + e.checklist.skipped}/{e.checklist.total}
            </span>
          </h2>
          {checklist.isPending ? (
            <Skeleton rows={3} />
          ) : checklist.isError ? (
            <ErrorState error={checklist.error} retry={() => void checklist.refetch()} />
          ) : (
            <>
              {open.length ? (
                <ul className="mt-2 divide-y divide-line bg-white">
                  {open.map((item) => (
                    <ItemRow
                      key={item.id}
                      item={item}
                      teamId={teamId}
                      editable={manager || item.assigneeUserId === me.id}
                      mine={item.assigneeUserId === me.id}
                      pending={item.dependsOn
                        .map((k) => byKey.get(k))
                        .filter(
                          (d): d is ChecklistItem =>
                            Boolean(d) && d!.status !== 'DONE' && d!.status !== 'SKIPPED',
                        )}
                    />
                  ))}
                </ul>
              ) : (
                <p className="mx-4 mt-2 rounded-[4px] bg-lv-soft px-4 py-3 text-sm text-lv-deep">
                  清单上的事都做完了。
                </p>
              )}
              {closed.length > 0 && (
                <>
                  <button
                    type="button"
                    aria-expanded={showDone}
                    onClick={() => setShowDone((v) => !v)}
                    className="flex h-11 w-full items-center gap-1 px-4 text-sm text-muted"
                  >
                    已完成 {closed.length} 项
                    <ChevronDown
                      aria-hidden="true"
                      className={clsx('size-4 transition-transform', showDone && 'rotate-180')}
                    />
                  </button>
                  {showDone && (
                    <ul className="divide-y divide-line bg-white">
                      {closed.map((item) => (
                        <ItemRow
                          key={item.id}
                          item={item}
                          teamId={teamId}
                          editable={manager || item.assigneeUserId === me.id}
                          mine={item.assigneeUserId === me.id}
                          pending={[]}
                        />
                      ))}
                    </ul>
                  )}
                </>
              )}
              {!manager && (
                <p className="px-4 pt-3 text-xs leading-relaxed text-muted">
                  清单由乐团管理员和教练维护；指派给你的事，做完可以自己勾上。
                </p>
              )}
            </>
          )}
        </section>
      )}
    </main>
  );
}

function ItemRow({
  item,
  teamId,
  editable,
  mine,
  pending,
}: {
  item: ChecklistItem;
  teamId: string;
  editable: boolean;
  mine: boolean;
  pending: ChecklistItem[];
}) {
  const queryClient = useQueryClient();
  const done = item.status === 'DONE' || item.status === 'SKIPPED';
  const toggle = useMutation({
    mutationFn: () =>
      call(() =>
        api.PATCH('/api/v1/checklist-items/{id}', {
          params: { path: { id: item.id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { status: done ? 'TODO' : 'DONE', version: item.version },
        }),
      ),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['checklist', teamId] });
      void queryClient.invalidateQueries({ queryKey: ['my-events'] });
    },
  });
  const left = calendarDaysLeft(item.dueDate);
  const blocked = !done && pending.length > 0;
  return (
    <li className="flex gap-3 px-4 py-3">
      {editable ? (
        <button
          type="button"
          role="checkbox"
          aria-checked={done}
          aria-label={item.title}
          disabled={toggle.isPending || blocked}
          onClick={() => toggle.mutate()}
          className={clsx(
            'mt-0.5 grid size-6 shrink-0 place-items-center rounded-[3px] border-2 disabled:opacity-40',
            done ? 'border-lv bg-lv text-white' : 'border-line bg-white',
          )}
        >
          {done && <Check aria-hidden="true" className="size-4" strokeWidth={3} />}
        </button>
      ) : (
        <span
          aria-hidden="true"
          className={clsx(
            'mt-0.5 grid size-6 shrink-0 place-items-center rounded-full',
            done ? 'bg-lv text-white' : 'bg-surface',
          )}
        >
          {done && <Check className="size-4" strokeWidth={3} />}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className={clsx('block leading-snug', done && 'text-muted line-through')}>
          {item.title}
          {item.status === 'SKIPPED' && <span className="ml-1 text-xs no-underline">（跳过）</span>}
        </span>
        <span className="mt-0.5 flex flex-wrap gap-x-2 text-xs">
          <span className={!done && left < 0 ? 'font-semibold text-zhu' : 'text-muted'}>
            {calendarLabel(item.dueDate)}前
            {!done && (left < 0 ? ` · 已过 ${-left} 天` : left <= 3 ? ` · 还剩 ${left} 天` : '')}
          </span>
          {item.status === 'DOING' && <span className="text-teng-deep">进行中</span>}
          {mine && <span className="text-navy">指派给你</span>}
        </span>
        {blocked && (
          <span className="mt-0.5 block text-xs text-muted">
            要先完成：{pending.map((d) => d.title).join('、')}
          </span>
        )}
        {toggle.isError && (
          <span className="mt-0.5 block text-xs text-zhu">{errorText(toggle.error)}</span>
        )}
      </span>
    </li>
  );
}
