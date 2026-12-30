'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type CSSProperties, useState } from 'react';
import { ErrorState, Section, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import { dayLabel, type Membership } from '@/lib/checkin';

const STATUS = {
  PENDING: { label: '等老师批', tone: 'var(--color-teng-text)' },
  APPROVED: { label: '已批准', tone: 'var(--color-lv-deep)' },
  REJECTED: { label: '没批准', tone: 'var(--color-zhu)' },
} as const;

/** 请假（WP1.10）：老师批准后，这几天不算缺勤 */
export function LeaveSection({ membership, today }: { membership: Membership; today: string }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [reason, setReason] = useState('');
  const leaves = useQuery({
    queryKey: ['leave-requests'],
    queryFn: () =>
      call(() => api.GET('/api/v1/me/leave-requests', { params: { query: { pageSize: 50 } } })),
  });
  const submit = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/leave-requests', {
          params: { header: { 'Idempotency-Key': idempotencyKey() } },
          body: { teamId: membership.teamId, from, to, reason: reason.trim() },
        }),
      ),
    onSuccess: () => {
      setOpen(false);
      setReason('');
      for (const key of ['leave-requests', 'wall', 'attendance'])
        void queryClient.invalidateQueries({ queryKey: [key] });
    },
  });
  const mine = (leaves.data?.items ?? []).filter((l) => l.teamId === membership.teamId);
  const valid = Boolean(reason.trim()) && from >= today && from <= to && !submit.isPending;

  return (
    <Section
      title="请假"
      more={
        !open && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="min-h-11 px-1 text-sm font-semibold text-navy"
          >
            我要请假
          </button>
        )
      }
    >
      {open && (
        <form
          className="card mb-3 px-4 py-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (valid) submit.mutate();
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm font-semibold">
              从
              <input
                type="date"
                value={from}
                min={today}
                onChange={(event) => {
                  setFrom(event.target.value);
                  if (event.target.value > to) setTo(event.target.value);
                }}
                className="mt-1 block h-11 w-full rounded-[3px] bg-surface px-2 font-num text-base font-normal"
              />
            </label>
            <label className="text-sm font-semibold">
              到
              <input
                type="date"
                value={to}
                min={from}
                onChange={(event) => setTo(event.target.value)}
                className="mt-1 block h-11 w-full rounded-[3px] bg-surface px-2 font-num text-base font-normal"
              />
            </label>
          </div>
          <label className="mt-3 block text-sm font-semibold">
            原因
            <textarea
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={200}
              rows={2}
              placeholder="例如：期中考试"
              className="mt-1 block w-full resize-none rounded-[3px] bg-surface px-3 py-2 text-base font-normal"
            />
          </label>
          <p className="mt-2 text-xs text-muted">老师批准后，这几天不算缺勤。</p>
          {submit.isError && <p className="mt-2 text-sm text-zhu">{errorText(submit.error)}</p>}
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="h-11 px-3 text-sm font-semibold text-muted"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={!valid || submit.isPending}
              className="btn btn-ghost disabled:opacity-50"
            >
              {submit.isPending ? '提交中…' : '提交给老师'}
            </button>
          </div>
        </form>
      )}
      {leaves.isPending ? (
        <Skeleton rows={1} />
      ) : leaves.isError ? (
        <ErrorState error={leaves.error} retry={() => void leaves.refetch()} />
      ) : mine.length ? (
        <ul className="space-y-2">
          {mine.map((leave) => {
            const status = STATUS[leave.status];
            return (
              <li key={leave.id} className="card-flat px-4 py-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[0.9375rem] font-semibold">
                    {leave.from === leave.to
                      ? dayLabel(leave.from)
                      : `${dayLabel(leave.from)} 至 ${dayLabel(leave.to)}`}
                  </span>
                  <span className="tag" style={{ '--tag': status.tone } as CSSProperties}>
                    {status.label}
                  </span>
                </div>
                <p className="mt-1 text-sm text-muted">{leave.reason}</p>
                {leave.reviewReason && (
                  <p className="mt-1 text-sm text-muted">老师：{leave.reviewReason}</p>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        !open && <p className="text-sm text-muted">还没有请过假。</p>
      )}
    </Section>
  );
}
