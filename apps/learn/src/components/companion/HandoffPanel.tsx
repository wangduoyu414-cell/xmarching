'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { UserCheck } from 'lucide-react';
import { useState } from 'react';
import { api, call, errorText, idempotencyKey } from '@/lib/client';

function toggle(list: string[], item: string) {
  return list.includes(item) ? list.filter((value) => value !== item) : [...list, item];
}

/** Server-issued turn IDs are the only units a student can share. */
export function HandoffPanel({ sessionId, studentId }: { sessionId: string; studentId: string }) {
  const [open, setOpen] = useState(false);
  const [turnIds, setTurns] = useState<string[]>([]);
  const [teacherUserIds, setTeachers] = useState<string[]>([]);
  const [reason, setReason] = useState('');
  const [preview, setPreview] = useState(false);
  const session = useQuery({
    queryKey: ['handoff-preview', studentId, sessionId],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/companion/sessions/{id}', { params: { path: { id: sessionId } } }),
      ),
    enabled: open,
    retry: false,
    refetchOnWindowFocus: false,
    gcTime: 0,
  });
  const send = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/companion/handoff', {
          params: { header: { 'Idempotency-Key': idempotencyKey() } },
          body: { sessionId, reason: reason.trim(), turnIds, teacherUserIds },
        }),
      ),
  });
  const data = session.data;
  const sent = send.isSuccess || data?.alreadyHandedOff;
  const recipients = data?.handoffRecipients ?? [];
  const turns = (data?.turns ?? []).filter((turn) => turn.canHandoff);
  const ready =
    turnIds.length > 0 &&
    teacherUserIds.length > 0 &&
    Boolean(reason.trim()) &&
    turnIds.every((id) => turns.some((turn) => turn.id === id)) &&
    teacherUserIds.every((id) => recipients.some((person) => person.id === id));
  return (
    <section className="card-flat space-y-3 p-4 text-sm">
      <h2 className="flex items-center gap-1.5 font-semibold text-navy">
        <UserCheck aria-hidden="true" className="size-4" />
        请老师答疑
      </h2>
      {sent ? (
        <p role="status">
          本次答疑已提交。之后的追问不会追加给老师，可在“我的 → 请老师答疑”查看回复。
        </p>
      ) : !open ? (
        <button type="button" className="btn btn-outline btn-sm" onClick={() => setOpen(true)}>
          选择要分享的问答和老师
        </button>
      ) : session.isPending ? (
        <p role="status">正在核对问答和可联系的老师…</p>
      ) : session.isError ? (
        <p role="alert">
          {errorText(session.error)}{' '}
          <button type="button" onClick={() => void session.refetch()}>
            重试
          </button>
        </p>
      ) : !recipients.length || !turns.length ? (
        <p>
          暂时没有可分享的问答或有资格接收的老师。
          <button type="button" onClick={() => void session.refetch()}>
            重新核对
          </button>
        </p>
      ) : (
        <>
          <p>
            仅分享勾选的整组问答和你的说明。第一位勾选的老师先接收，授权运营人员可查看并在你勾选的老师之间转派。后续追问不会自动分享。
          </p>
          <fieldset className="space-y-2" disabled={preview || send.isPending}>
            <legend className="font-semibold">{preview ? '即将分享的问答' : '选择问答'}</legend>
            {turns
              .filter((t) => !preview || turnIds.includes(t.id))
              .map((t) => (
                <label
                  key={t.id}
                  className="block cursor-pointer rounded border border-line p-3 wrap-anywhere"
                >
                  <input
                    type="checkbox"
                    checked={turnIds.includes(t.id)}
                    onChange={() => setTurns(toggle(turnIds, t.id))}
                  />{' '}
                  {t.question}
                  <span className="mt-1 block whitespace-pre-wrap text-xs text-faint">
                    AI 回答 {t.answer}
                  </span>
                </label>
              ))}
          </fieldset>
          <fieldset disabled={preview || send.isPending}>
            <legend className="font-semibold">允许接收的老师（最多 8 位）</legend>
            {recipients
              .filter((t) => !preview || teacherUserIds.includes(t.id))
              .map((t) => (
                <label key={t.id} className="mr-4 inline-flex min-h-11 items-center gap-2">
                  <input
                    type="checkbox"
                    checked={teacherUserIds.includes(t.id)}
                    disabled={!teacherUserIds.includes(t.id) && teacherUserIds.length >= 8}
                    onChange={() => setTeachers(toggle(teacherUserIds, t.id))}
                  />
                  {t.displayName}
                  {teacherUserIds[0] === t.id ? '（首位）' : ''}
                </label>
              ))}
          </fieldset>
          <label className="block">
            想请老师看什么
            <textarea
              className="mt-1 block w-full rounded border border-line p-2"
              rows={2}
              value={reason}
              maxLength={200}
              disabled={preview || send.isPending}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="btn btn-navy btn-sm disabled:opacity-50"
              disabled={!ready || send.isPending}
              onClick={() => (preview ? send.mutate() : setPreview(true))}
            >
              {send.isPending ? '正在发送…' : preview ? '确认发送' : '预览分享内容'}
            </button>
            <button
              type="button"
              disabled={send.isPending}
              onClick={() => (preview ? setPreview(false) : setOpen(false))}
            >
              {preview ? '返回修改' : '收起'}
            </button>
          </div>
          {send.isError && (
            <p role="alert" className="text-zhu">
              {errorText(send.error)} 请核对接收人和问答后重试。
            </p>
          )}
        </>
      )}
    </section>
  );
}
