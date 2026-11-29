'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Section, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey } from '@/lib/client';

const TYPE: Record<string, string> = {
  JUNIOR: '初中',
  SENIOR: '高中',
  COMPLETE: '完全中学',
  NINE_YEAR: '九年一贯制',
  PRIMARY: '小学',
  UNIVERSITY: '大学',
  OTHER: '其他',
};

type Request = NonNullable<Awaited<ReturnType<typeof fetchRequests>>>['items'][number];

function fetchRequests(regionCode: string) {
  return call(() =>
    api.GET('/api/v1/manage/school-requests', {
      params: { query: { status: 'PENDING', region: regionCode, pageSize: 100 } },
    }),
  );
}

/** 区域负责人：学生找不到自己的学校时提交的新学校，核对后通过或不通过（重名的由运营在后台合并） */
export function RegionPanel({ regionCode }: { regionCode: string }) {
  const requests = useQuery({
    queryKey: ['school-requests', regionCode],
    queryFn: () => fetchRequests(regionCode),
  });
  const items = requests.data?.items ?? [];
  return (
    <Section title="新学校申请">
      {requests.isPending ? (
        <Skeleton rows={1} />
      ) : items.length ? (
        <ul className="space-y-2 lg:max-w-2xl">
          {items.map((r) => (
            <RequestRow key={r.id} request={r} regionCode={regionCode} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">没有待审核的新学校。</p>
      )}
    </Section>
  );
}

function RequestRow({ request, regionCode }: { request: Request; regionCode: string }) {
  const queryClient = useQueryClient();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const review = useMutation({
    mutationFn: (decision: 'APPROVE' | 'REJECT') =>
      call(() =>
        api.POST('/api/v1/manage/school-requests/{id}/review', {
          params: { path: { id: request.id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: {
            decision,
            version: request.version,
            ...(decision === 'REJECT' ? { reason: reason.trim() } : {}),
          },
        }),
      ),
    onSuccess: () =>
      void queryClient.invalidateQueries({ queryKey: ['school-requests', regionCode] }),
  });
  return (
    <li className="card-flat px-4 py-3">
      <p className="font-semibold">{request.name}</p>
      <p className="text-sm text-muted">
        {TYPE[request.type] ?? request.type} · {request.regionCode}
        {request.note ? ` · ${request.note}` : ''}
      </p>
      {rejecting ? (
        <div className="mt-3 flex gap-2">
          <input
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="不通过的原因"
            maxLength={200}
            className="h-11 min-w-0 flex-1 rounded-[3px] bg-surface px-3 text-base"
          />
          <button
            type="button"
            disabled={!reason.trim() || review.isPending}
            onClick={() => review.mutate('REJECT')}
            className="btn btn-ghost btn-sm disabled:opacity-50"
          >
            不通过
          </button>
        </div>
      ) : (
        <div className="mt-3 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setRejecting(true)}
            className="h-9 px-2 text-sm font-semibold text-muted"
          >
            不通过
          </button>
          <button
            type="button"
            disabled={review.isPending}
            onClick={() => review.mutate('APPROVE')}
            className="btn btn-ghost btn-sm"
          >
            通过，加入学校库
          </button>
        </div>
      )}
      {review.isError && <p className="mt-2 text-sm text-zhu">{errorText(review.error)}</p>}
    </li>
  );
}
