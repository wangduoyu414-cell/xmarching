'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import Link from 'next/link';
import { api, call, errorText, idempotencyKey, type Me } from '@/lib/client';
import { recordingScope, recordingTermsKnown, type Homework } from '@/lib/homework';
import { collectPages } from '@/lib/homework-pages';
import { homeworkAction } from '@/lib/homework-recovery';
import { useHomeworkAction } from './HomeworkConnection';

/** 只有当前作业的决定能开放上传。跟练镜、原始录音及别的作业的授权都不能代替。 */
export function RecordingDecision({ me, homework: h }: { me: Me; homework: Homework }) {
  const queryClient = useQueryClient();
  const [confirmOffline, setConfirmOffline] = useState(false);
  const [selected, setSelected] = useState('');
  const mayRequest = h.recordingConsent === 'REQUIRED' && recordingTermsKnown(h);
  const guardians = useQuery({
    queryKey: ['guardian-bindings', me.id, 'homework'],
    queryFn: ({ signal }) =>
      collectPages(
        (page) =>
          call(() =>
            api.GET('/api/v1/me/guardian-bindings', {
              params: { query: { status: 'APPROVED', pageSize: 100, page } },
              signal,
            }),
          ),
        signal,
      ),
    enabled: mayRequest,
    refetchOnWindowFocus: 'always',
  });
  const approved = (guardians.data?.items ?? []).filter(
    (b) => b.childUserId === me.id && b.status === 'APPROVED',
  );
  const guardian =
    approved.find((b) => b.id === selected) ?? (approved.length === 1 ? approved[0] : undefined);
  const lifetime = useHomeworkAction();
  const decision = useMutation({
    ...homeworkAction,
    mutationFn: async (action: 'offline' | 'ask') => {
      const signal = lifetime.signal();
      const header = { 'Idempotency-Key': idempotencyKey() };
      if (action === 'offline') {
        await call(() =>
          api.POST('/api/v1/homework/{id}/request-offline', {
            signal,
            params: { path: { id: h.id }, header },
            body: { version: h.version },
          }),
        );
      } else if (guardian && mayRequest) {
        await call(() =>
          api.POST('/api/v1/me/guardian-requests', {
            signal,
            params: { header },
            body: {
              kind: 'HOMEWORK_RECORDING',
              guardianUserId: guardian.guardianUserId,
              targetId: h.id,
              targetVersion: h.version,
            },
          }),
        );
      }
    },
    onSettled: async () => {
      await Promise.all(
        ['guardian-requests', 'homework', 'my-homework'].map((key) =>
          queryClient.invalidateQueries({ queryKey: [key] }),
        ),
      );
    },
  });
  const offline = h.recordingConsent === 'OFFLINE' || h.recordingConsent === 'OFFLINE_DONE';
  const pending = h.recordingConsent === 'PENDING';
  return (
    <section className="card mx-4 mt-5 break-words px-4 py-5">
      <h2 className="title text-[1.0625rem]">
        {offline ? '线下示范' : pending ? '等家长确认' : '这份作业需要家长确认'}
      </h2>
      {offline ? (
        <p role="status" className="mt-2 text-sm text-muted">
          {h.recordingConsent === 'OFFLINE_DONE'
            ? '老师已确认这次示范。'
            : '请和老师约好时间，当面示范这段练习。'}
          无需录制或上传。
        </p>
      ) : (
        <>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            {h.kind === 'AUDIO' ? '录音' : '录像'}仅用于这份作业的首交和一次退回重交。
            {recordingScope(h)}家长不同意时改为线下示范。
          </p>
          {pending ? (
            <p className="mt-3 text-sm text-navy" role="status">
              已发送给家长，确认后这里会自动更新。等待时可以继续练习。
            </p>
          ) : (
            <>
              {!mayRequest ? (
                <p className="mt-2 text-sm text-muted">
                  当前作业的设置暂不支持在线录制。请联系老师。
                </p>
              ) : guardians.isPending ? (
                <p className="mt-2 text-sm text-muted">正在读取监护关系…</p>
              ) : guardians.isError ? (
                <button
                  type="button"
                  onClick={() => void guardians.refetch()}
                  className="min-h-11 text-sm font-semibold text-navy underline"
                >
                  监护信息加载失败，重试
                </button>
              ) : approved.length === 0 ? (
                <p className="mt-3 text-sm text-muted">
                  还没有绑定家长。
                  <Link href="/me#guardian" className="font-semibold text-navy underline">
                    去绑定家长
                  </Link>
                </p>
              ) : (
                <>
                  {approved.length > 1 && (
                    <label className="mt-3 block text-sm font-semibold">
                      由谁确认
                      <select
                        value={selected}
                        onChange={(e) => setSelected(e.target.value)}
                        className="mt-1 block h-11 w-full rounded-[3px] bg-surface px-3 font-normal"
                      >
                        <option value="">选择已绑定的家长</option>
                        {approved.map((binding) => (
                          <option key={binding.id} value={binding.id}>
                            {binding.relationship} · 绑定于{' '}
                            {binding.boundAt?.slice(0, 10) ?? binding.createdAt.slice(0, 10)}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <button
                    type="button"
                    onClick={() => decision.mutate('ask')}
                    disabled={!guardian || decision.isPending || confirmOffline}
                    className="btn btn-flag mt-4 disabled:opacity-50"
                  >
                    {decision.isPending && decision.variables === 'ask'
                      ? '发送中…'
                      : '请家长确认这份作业'}
                  </button>
                </>
              )}
              {h.recordingConsent === 'REQUIRED' &&
                (!h.submissionStatus || h.submissionStatus === 'RETURNED') &&
                (confirmOffline ? (
                  <div className="mt-4 border-t border-line pt-3">
                    <p className="text-sm">
                      确认后请找老师当面示范。这份作业将不再开放在线录制和上传。
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="btn btn-ghost"
                        disabled={decision.isPending}
                        onClick={() => setConfirmOffline(false)}
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        className="btn btn-flag"
                        disabled={decision.isPending}
                        onClick={() => decision.mutate('offline')}
                      >
                        确认线下示范
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={decision.isPending}
                    onClick={() => setConfirmOffline(true)}
                    className="mt-2 block min-h-11 text-sm font-semibold text-navy underline"
                  >
                    不录制，改为线下示范
                  </button>
                ))}
              {decision.isError && (
                <p role="alert" className="mt-2 text-sm text-zhu-text">
                  {errorText(decision.error)}
                </p>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
