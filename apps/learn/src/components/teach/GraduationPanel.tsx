'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { GraduationCap, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { ErrorState, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import { useConfirm } from '@xmarching/community-ui';

const DAY_FMT = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  timeZone: 'Asia/Shanghai',
});

/**
 * 毕业“最后一场”与校友（WP4.3）：
 * 老师批量为在团成员办理毕业、关联“最后一场”节目（自动转校友并发放纪念海报入口），
 * 误操作可按版本撤销恢复原角色。
 */
export function GraduationPanel({ teamId }: { teamId: string }) {
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [lastShowId, setLastShowId] = useState('');
  const [reason, setReason] = useState('本学年顺利毕业，转为乐团校友');
  const [gradDate, setGradDate] = useState(() =>
    new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10),
  );

  const current = useQuery({
    queryKey: ['team-graduations', teamId, 'CURRENT'],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/teams/{id}/graduations', {
          params: { path: { id: teamId }, query: { state: 'CURRENT', pageSize: 100 } },
        }),
      ),
  });

  const alumni = useQuery({
    queryKey: ['team-graduations', teamId, 'ALUMNI'],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/teams/{id}/graduations', {
          params: { path: { id: teamId }, query: { state: 'ALUMNI', pageSize: 100 } },
        }),
      ),
  });

  const shows = useQuery({
    queryKey: ['team-shows', teamId],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/teams/{id}/shows', {
          params: { path: { id: teamId }, query: { lang: 'zh-CN' } },
        }),
      ),
    retry: false,
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['team-graduations', teamId] });
    void queryClient.invalidateQueries({ queryKey: ['team-members'] });
  };

  const graduate = useMutation({
    mutationFn: () => {
      const members = (current.data?.items ?? [])
        .filter((m) => selected.has(m.id))
        .map((m) => ({ id: m.id, version: m.version }));
      return call(() =>
        api.POST('/api/v1/teams/{id}/graduations', {
          params: { path: { id: teamId }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: {
            members,
            reason: reason.trim(),
            ...(gradDate
              ? { graduatedAt: new Date(`${gradDate}T12:00:00+08:00`).toISOString() }
              : {}),
            ...(lastShowId ? { lastShowId } : {}),
          },
        }),
      );
    },
    onSuccess: () => {
      setSelected(new Set());
      invalidate();
    },
  });

  const revoke = useMutation({
    mutationFn: ({ id, version, note }: { id: string; version: number; note: string }) =>
      call(() =>
        api.POST('/api/v1/team-members/{id}/graduation/revoke', {
          params: { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { version, reason: note },
        }),
      ),
    onSuccess: invalidate,
  });

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const currentItems = current.data?.items ?? [];
  const alumniItems = alumni.data?.items ?? [];

  return (
    <section className="px-4 pt-4">
      <div className="mb-3">
        <h2 className="title text-[1.0625rem]">毕业“最后一场”与校友</h2>
        <p className="mt-0.5 text-xs text-muted">
          批量标记毕业生后，队员自动转为校友并保留团龄，本人可在“我的 →
          毕业与校友”生成私密纪念海报。
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
        <div className="card p-4 text-sm">
          <h3 className="title text-base text-navy">
            在团成员（勾选办理毕业）
            {selected.size > 0 && (
              <span className="ml-2 font-num text-xs font-normal text-muted">
                已选 {selected.size} 人
              </span>
            )}
          </h3>

          {current.isPending ? (
            <div className="mt-3">
              <Skeleton rows={2} />
            </div>
          ) : current.isError ? (
            <ErrorState error={current.error} retry={() => void current.refetch()} />
          ) : currentItems.length ? (
            <>
              <ul className="mt-3 max-h-72 divide-y divide-line overflow-y-auto rounded-[3px] border border-line">
                {currentItems.map((m) => (
                  <li key={m.id}>
                    <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-surface">
                      <input
                        type="checkbox"
                        checked={selected.has(m.id)}
                        onChange={() => toggle(m.id)}
                        className="size-4 shrink-0"
                      />
                      <span className="min-w-0 flex-1 truncate font-semibold">{m.displayName}</span>
                      <span className="shrink-0 text-xs text-muted">{m.role}</span>
                    </label>
                  </li>
                ))}
              </ul>

              <div className="mt-4 space-y-3 border-t border-line pt-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block font-semibold">
                    毕业日期（北京）
                    <input
                      type="date"
                      value={gradDate}
                      onChange={(e) => setGradDate(e.target.value)}
                      className="mt-1 block h-10 w-full rounded-[3px] border border-line bg-surface px-3 font-normal"
                    />
                  </label>
                  <label className="block font-semibold">
                    “最后一场”节目（可选）
                    <select
                      value={lastShowId}
                      onChange={(e) => setLastShowId(e.target.value)}
                      className="mt-1 block h-10 w-full rounded-[3px] border border-line bg-surface px-2 font-normal"
                    >
                      <option value="">暂不关联节目</option>
                      {(shows.data ?? []).map((sh) => (
                        <option key={sh.id} value={sh.id}>
                          {sh.title}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <label className="block font-semibold">
                  毕业寄语 / 办理说明
                  <input
                    value={reason}
                    maxLength={500}
                    onChange={(e) => setReason(e.target.value)}
                    className="mt-1 block h-10 w-full rounded-[3px] border border-line bg-surface px-3 font-normal"
                  />
                </label>

                {graduate.isError && (
                  <p className="text-zhu">
                    {graduate.error instanceof ApiError &&
                    (graduate.error.details as { reason?: string } | undefined)?.reason ===
                      'CONFIRMED_PARTICIPATION_REQUIRED'
                      ? '所选成员尚无该节目的确认参演记录，请改选其参演过的节目或选择“暂不关联节目”。'
                      : errorText(graduate.error)}
                  </p>
                )}
                {graduate.isSuccess && (
                  <p className="text-lv-deep">已完成批量毕业，已通知毕业生领取纪念海报。</p>
                )}

                <button
                  type="button"
                  disabled={!selected.size || !reason.trim() || graduate.isPending}
                  onClick={async () => {
                    if (
                      await confirm({
                        title: `确认为选中的 ${selected.size} 位成员办理毕业并转为校友？`,
                        body: '之后可撤销。',
                        confirmText: '确认毕业',
                        tone: 'danger',
                      })
                    ) {
                      graduate.mutate();
                    }
                  }}
                  className="btn btn-flag btn-sm disabled:opacity-50"
                >
                  <GraduationCap aria-hidden="true" className="size-4" />
                  {graduate.isPending ? '办理中…' : `确认批量毕业（${selected.size}）`}
                </button>
              </div>
            </>
          ) : (
            <p className="mt-3 text-muted">当前没有可办理毕业的在团成员。</p>
          )}
        </div>

        <div className="card-flat p-4 text-sm">
          <h3 className="title text-base text-navy">
            已转校友名单
            <span className="ml-2 font-num text-xs font-normal text-muted">
              {alumniItems.length}
            </span>
          </h3>
          {alumni.isPending ? (
            <div className="mt-3">
              <Skeleton rows={2} />
            </div>
          ) : alumni.isError ? (
            <ErrorState error={alumni.error} retry={() => void alumni.refetch()} />
          ) : alumniItems.length ? (
            <ul className="mt-3 divide-y divide-line">
              {alumniItems.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{a.displayName}</p>
                    <p className="text-xs text-muted">
                      {a.graduatedAt ? `${DAY_FMT.format(new Date(a.graduatedAt))} 毕业` : '校友'}
                      {a.lastShowTitle ? ` · 最后一场《${a.lastShowTitle}》` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={revoke.isPending}
                    onClick={() => {
                      const note = window.prompt(
                        '输入撤销原因（恢复为毕业前的成员角色）：',
                        '误操作撤回',
                      );
                      if (note && note.trim()) {
                        revoke.mutate({ id: a.id, version: a.version, note: note.trim() });
                      }
                    }}
                    className="inline-flex h-8 items-center gap-1 rounded-[3px] px-2 text-xs font-semibold text-muted hover:bg-surface hover:text-navy"
                  >
                    <RotateCcw aria-hidden="true" className="size-3.5" />
                    撤销毕业
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-muted">还没有已毕业的校友记录。</p>
          )}
          {revoke.isError && <p className="mt-2 text-zhu">{errorText(revoke.error)}</p>}
        </div>
      </div>
    </section>
  );
}
