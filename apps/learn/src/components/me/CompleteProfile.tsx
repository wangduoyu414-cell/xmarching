'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { useEffect, useRef } from 'react';
import { api, call, errorText } from '@/lib/client';

/** 补完学生姓名，继续支付已经创建的订单，不重复下单。 */
export function CompleteProfile({
  error,
  resume,
  cancel,
}: {
  error: unknown;
  resume: () => void;
  cancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const qc = useQueryClient();
  const needed = error instanceof ApiError && error.code === 'PROFILE_INCOMPLETE';
  const save = useMutation({
    mutationFn: (realName: string) => call(() => api.PATCH('/api/v1/me', { body: { realName } })),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['me'] });
      resume();
    },
  });
  useEffect(() => {
    if (needed) ref.current?.showModal();
  }, [needed]);
  if (!needed) return null;
  return (
    <dialog
      ref={ref}
      aria-label="补充真实姓名"
      onCancel={(e) => {
        e.preventDefault();
        if (!save.isPending) cancel();
      }}
      className="m-auto w-[min(90vw,24rem)] rounded-card bg-white p-5 text-navy backdrop:bg-black/40"
    >
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          const name = String(new FormData(event.currentTarget).get('realName') ?? '').trim();
          if (!save.isPending && name.length >= 2) save.mutate(name);
        }}
      >
        <label className="block text-base font-semibold">
          付款前请补充真实姓名
          <input
            name="realName"
            className="mt-2 block min-h-11 w-full rounded border border-line px-3"
            autoComplete="name"
            minLength={2}
            maxLength={50}
            required
            pattern=".*\S.*\S.*"
            title="请填写与证件一致的姓名，至少两个字"
          />
        </label>
        {save.isError && (
          <p role="alert" className="text-zhu">
            {errorText(save.error)}
          </p>
        )}
        <div className="flex gap-3">
          <button type="submit" disabled={save.isPending} className="btn btn-flag">
            保存并继续付款
          </button>
          <button
            type="button"
            disabled={save.isPending}
            onClick={cancel}
            className="btn btn-ghost"
          >
            取消
          </button>
        </div>
      </form>
    </dialog>
  );
}
