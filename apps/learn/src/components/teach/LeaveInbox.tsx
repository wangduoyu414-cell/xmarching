'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ErrorState, Section, Skeleton } from '@/components/States';
import { collectPages } from '@/lib/homework-pages';
import { dayLabel } from '@/lib/checkin';
import { api, call, errorText, idempotencyKey } from '@/lib/client';

type Leave = NonNullable<Awaited<ReturnType<typeof fetchLeaves>>>['items'][number];

function fetchLeaves(teamId: string, signal: AbortSignal) {
  return collectPages(
    (page) =>
      call(() =>
        api.GET('/api/v1/me/leave-requests', {
          params: { query: { scopeId: teamId, status: 'PENDING', page, pageSize: 50 } },
          signal,
        }),
      ),
    signal,
  );
}

/** 待批请假（WP1.10）：批准后这几天不算缺勤；不批要写原因，学生能看到 */
export function LeaveInbox({ teamId }: { teamId: string }) {
  const leaves = useQuery({
    queryKey: ['leave-requests', 'team', teamId],
    queryFn: ({ signal }) => fetchLeaves(teamId, signal),
  });
  const items = leaves.data?.items ?? [];
  return (
    <Section
      title="待批请假"
      more={
        leaves.isSuccess && items.length ? (
          <span className="font-num text-sm text-muted">{leaves.data.total}</span>
        ) : null
      }
    >
      {leaves.isPending ? (
        <Skeleton rows={1} />
      ) : leaves.isError ? (
        <ErrorState error={leaves.error} retry={() => void leaves.refetch()} />
      ) : items.length ? (
        <ul className="space-y-2">
          {items.map((leave) => (
            <LeaveRow key={leave.id} leave={leave} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">没有待批的请假。</p>
      )}
    </Section>
  );
}

function LeaveRow({ leave }: { leave: Leave }) {
  const queryClient = useQueryClient();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const review = useMutation({
    mutationFn: (decision: 'APPROVE' | 'REJECT') =>
      call(() =>
        api.POST('/api/v1/leave-requests/{id}/review', {
          params: { path: { id: leave.id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: {
            decision,
            version: leave.version,
            ...(decision === 'REJECT' ? { reason: reason.trim() } : {}),
          },
        }),
      ),
    onSuccess: () => {
      for (const key of ['leave-requests', 'attendance', 'wall'])
        void queryClient.invalidateQueries({ queryKey: [key] });
    },
  });
  return (
    <li className="card-flat px-4 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="font-semibold">{leave.userName ?? '队员'}</span>
        <span className="text-sm text-muted">
          {leave.from === leave.to
            ? dayLabel(leave.from)
            : `${dayLabel(leave.from)} 至 ${dayLabel(leave.to)}`}
        </span>
      </div>
      <p className="mt-1 text-sm">{leave.reason}</p>
      {rejecting ? (
        <div className="mt-3 flex gap-2">
          <input
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="不批的原因，学生能看到"
            maxLength={200}
            className="h-11 min-w-0 flex-1 rounded-[3px] bg-surface px-3 text-base"
          />
          <button
            type="button"
            disabled={!reason.trim() || review.isPending}
            onClick={() => review.mutate('REJECT')}
            className="btn btn-ghost btn-sm disabled:opacity-50"
          >
            不批
          </button>
        </div>
      ) : (
        <div className="mt-3 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setRejecting(true)}
            className="h-9 px-2 text-sm font-semibold text-muted"
          >
            不批
          </button>
          <button
            type="button"
            disabled={review.isPending}
            onClick={() => review.mutate('APPROVE')}
            className="btn btn-ghost btn-sm"
          >
            批准
          </button>
        </div>
      )}
      {review.isError && <p className="mt-2 text-sm text-zhu">{errorText(review.error)}</p>}
    </li>
  );
}
