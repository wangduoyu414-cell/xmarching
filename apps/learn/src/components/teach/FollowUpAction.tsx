'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, call, idempotencyKey } from '@/lib/client';
import { useHomeworkAction } from '@/components/homework/HomeworkConnection';
import { homeworkAction } from '@/lib/homework-recovery';
import { requireTeachingAccount, teachingError } from '@/lib/teach';
import type { Submission } from '@/lib/homework';

export function ScoreInput({
  score,
  onChange,
}: {
  score: string;
  onChange: (score: string) => void;
}) {
  return (
    <label className="mt-3 block text-sm font-semibold">
      分数（0–100，可不填）
      <input
        inputMode="numeric"
        value={score}
        onChange={(event) => onChange(event.target.value.replace(/\D/g, '').slice(0, 3))}
        className="mt-1 block h-11 w-28 rounded-[3px] bg-surface px-3 font-num text-base font-normal"
      />
      {Number(score) > 100 && <span className="mt-1 block text-zhu">分数不能超过 100。</span>}
    </label>
  );
}

export function FollowUpAction({
  submission,
  actorId,
}: {
  submission: Submission;
  actorId: string;
}) {
  const queryClient = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const [score, setScore] = useState('');
  const inPerson = submission.followUp === 'IN_PERSON';
  const lifetime = useHomeworkAction();
  const resolve = useMutation({
    ...homeworkAction,
    mutationFn: async () => {
      const signal = lifetime.signal();
      await requireTeachingAccount(actorId);
      signal.throwIfAborted();
      return call(() =>
        api.POST('/api/v1/homework-submissions/{id}/resolve-follow-up', {
          signal,
          params: { path: { id: submission.id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: {
            version: submission.version,
            ...(inPerson && score ? { grade: Number(score) } : {}),
          },
        }),
      );
    },
    onSuccess: (record) => {
      queryClient.setQueryData(['submission', submission.id, actorId], {
        ...submission,
        ...record,
      });
      for (const key of [
        'submission',
        'submissions',
        'submission-comparison',
        'homework',
        'my-homework',
      ])
        void queryClient.invalidateQueries({ queryKey: [key] });
      setConfirm(false);
    },
  });
  if (!inPerson && submission.followUp !== 'SECTION') return null;
  if (resolve.isSuccess)
    return (
      <p role="status" className="mt-2 text-sm font-semibold text-lv-deep">
        跟进已完成
      </p>
    );
  return !confirm ? (
    <button
      type="button"
      className="mt-1 min-h-11 text-sm font-semibold text-navy underline"
      onClick={() => setConfirm(true)}
    >
      {inPerson ? '已当面核对' : '标记分排完成'}
    </button>
  ) : (
    <div className="border-t border-line pt-3">
      <p className="text-sm text-muted">确认完成后，这条记录会移出待办。原复核意见仍会保留。</p>
      {inPerson && <ScoreInput score={score} onChange={setScore} />}
      {resolve.isError && (
        <p role="alert" className="mt-2 text-sm text-zhu">
          {teachingError(resolve.error)}
        </p>
      )}
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <button
          type="button"
          disabled={resolve.isPending}
          onClick={() => setConfirm(false)}
          className="min-h-11 px-3 text-sm font-semibold text-muted"
        >
          取消
        </button>
        <button
          type="button"
          disabled={resolve.isPending || Number(score) > 100}
          onClick={() => resolve.mutate()}
          className="btn btn-ghost disabled:opacity-50"
        >
          {resolve.isPending ? '保存中…' : '确认完成'}
        </button>
      </div>
    </div>
  );
}
