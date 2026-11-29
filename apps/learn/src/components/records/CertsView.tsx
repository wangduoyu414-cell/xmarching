'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { useRef, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { Empty, ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import {
  CREDIT_SOURCE,
  DAY,
  PERSONAL_VERIFICATIONS,
  VERIFICATION_STATUS,
  VERIFICATION_TYPE,
} from '@/lib/records';
import { useMe } from '@/lib/session';
import { EvidencePicker, type Uploaded } from './Evidence';

/**
 * 认证与学时（09 §4.8；10 号计划 WP1.4“认证申请，例如老师上传证书”）：
 * 认证决定社区里显示的身份标识和能做的事（例如老师与学生私聊按“老师”判断）；
 * 学时来自上课、直播、看片会嘉宾、社区答疑和审核，按年汇总。
 */
export function CertsView() {
  const { me, loading } = useMe();
  return (
    <main className="pb-10">
      <AppBar title="认证与学时" back="/me" />
      {loading ? (
        <Skeleton />
      ) : !me ? (
        <LoginCard body="登录后申请老师、专家、评委认证，查看学时。" />
      ) : (
        <>
          <Verifications userId={me.id} minor={me.isMinor} />
          <Hours />
        </>
      )}
    </main>
  );
}

function Verifications({ userId, minor }: { userId: string; minor: boolean }) {
  const list = useQuery({
    queryKey: ['my-verifications'],
    queryFn: () =>
      call(() => api.GET('/api/v1/me/verifications', { params: { query: { pageSize: 50 } } })),
  });
  const [applying, setApplying] = useState<(typeof PERSONAL_VERIFICATIONS)[number]['type'] | null>(
    null,
  );
  const mine = list.data?.items ?? [];
  const active = (type: string) =>
    mine.some((v) => v.type === type && (v.status === 'PENDING' || v.status === 'APPROVED'));
  // 未成年账号不在这里申请认证
  const options = minor ? [] : PERSONAL_VERIFICATIONS;

  return (
    <section className="px-4 pt-4">
      <h2 className="title text-[1.0625rem]">认证</h2>
      {list.isPending ? (
        <Skeleton rows={2} />
      ) : list.isError ? (
        <ErrorState error={list.error} retry={() => void list.refetch()} />
      ) : (
        <>
          {mine.length > 0 && (
            <ul className="card-flat mt-2 divide-y divide-line">
              {mine.map((v) => (
                <li key={v.id} className="flex items-start justify-between gap-3 px-4 py-3 text-sm">
                  <span className="min-w-0">
                    <span className="font-semibold">{VERIFICATION_TYPE[v.type]}认证</span>
                    {v.subjectLabel && <span className="ml-1.5 text-muted">{v.subjectLabel}</span>}
                    <span className="block text-xs text-faint">
                      {DAY.format(new Date(v.createdAt))} 申请
                      {v.validTo && ` · 有效期到 ${DAY.format(new Date(v.validTo))}`}
                      {v.rejectReason && v.status === 'REJECTED' && ` · 原因：${v.rejectReason}`}
                    </span>
                  </span>
                  <span
                    className={clsx(
                      'shrink-0',
                      v.status === 'APPROVED'
                        ? 'font-semibold text-lv-deep'
                        : v.status === 'PENDING'
                          ? 'font-semibold text-teng-deep'
                          : 'text-muted',
                    )}
                  >
                    {VERIFICATION_STATUS[v.status]}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {!mine.length && !options.length && (
            <p className="mt-2 text-sm text-muted">还没有认证。</p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            {options.map((o) => (
              <button
                key={o.type}
                type="button"
                disabled={active(o.type)}
                aria-pressed={applying === o.type}
                onClick={() => setApplying(applying === o.type ? null : o.type)}
                className={clsx(
                  'h-9 rounded-[3px] px-3 text-sm font-semibold disabled:opacity-40',
                  applying === o.type
                    ? 'bg-navy text-white'
                    : 'bg-card text-navy shadow-[0_0_0_1px_var(--color-line)]',
                )}
              >
                申请{VERIFICATION_TYPE[o.type]}认证
              </button>
            ))}
          </div>
          {applying && (
            <Apply
              key={applying}
              type={applying}
              userId={userId}
              onDone={() => setApplying(null)}
            />
          )}
        </>
      )}
    </section>
  );
}

function Apply({
  type,
  userId,
  onDone,
}: {
  type: (typeof PERSONAL_VERIFICATIONS)[number]['type'];
  userId: string;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const key = useRef(idempotencyKey());
  const [files, setFiles] = useState<Uploaded[]>([]);
  const [text, setText] = useState('');
  const option = PERSONAL_VERIFICATIONS.find((o) => o.type === type)!;
  const submit = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/verifications', {
          params: { header: { 'Idempotency-Key': key.current } },
          body: {
            subjectType: 'USER',
            subjectId: userId,
            type,
            evidenceFileIds: files.map((f) => f.id),
            ...(text.trim() ? { evidenceText: text.trim() } : {}),
          },
        }),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['my-verifications'] });
      onDone();
    },
  });
  return (
    <div className="card mt-3 px-4 py-4">
      <p className="text-sm font-semibold">{VERIFICATION_TYPE[type]}认证要交的材料</p>
      <p className="mt-1 text-sm text-muted">{option.evidence}</p>
      <textarea
        value={text}
        onChange={(event) => setText(event.target.value)}
        rows={2}
        maxLength={2000}
        aria-label="补充说明"
        placeholder="补充说明（可不填）"
        className="mt-3 block w-full rounded-[3px] bg-surface px-3 py-2 text-base"
      />
      <div className="mt-3">
        <EvidencePicker files={files} onChange={setFiles} />
      </div>
      {submit.isError && <p className="mt-2 text-sm text-zhu">{errorText(submit.error)}</p>}
      <button
        type="button"
        disabled={!files.length || submit.isPending}
        onClick={() => submit.mutate()}
        className="btn btn-flag mt-3 disabled:opacity-50"
      >
        {submit.isPending ? '提交中…' : '提交审核'}
      </button>
    </div>
  );
}

function Hours() {
  const list = useQuery({
    queryKey: ['learning-credits'],
    queryFn: () =>
      call(() => api.GET('/api/v1/me/learning-credits', { params: { query: { pageSize: 100 } } })),
  });
  if (list.isPending) return <Skeleton rows={2} />;
  if (list.isError) return <ErrorState error={list.error} retry={() => void list.refetch()} />;
  const years = new Map<number, typeof list.data.items>();
  for (const c of list.data.items) years.set(c.year, [...(years.get(c.year) ?? []), c]);
  return (
    <section className="mt-6 px-4">
      <h2 className="title text-[1.0625rem]">学时</h2>
      {!list.data.items.length ? (
        <Empty
          title="还没有学时"
          body="上课、看直播、做看片会嘉宾、在社区答疑和审核，都会按规则记学时。"
        />
      ) : (
        [...years.entries()]
          .sort(([a], [b]) => b - a)
          .map(([year, rows]) => (
            <div key={year} className="card-flat mt-2 px-4 py-3">
              <p className="flex items-baseline justify-between">
                <span className="font-semibold">{year} 年</span>
                <span className="font-num text-lg font-bold text-navy">
                  {rows.reduce((sum, r) => sum + r.hours, 0).toFixed(1)}
                  <span className="ml-0.5 text-xs font-normal text-muted">学时</span>
                </span>
              </p>
              <ul className="mt-1 space-y-0.5 text-sm text-muted">
                {Object.entries(
                  rows.reduce<Record<string, number>>(
                    (acc, r) => ({ ...acc, [r.source]: (acc[r.source] ?? 0) + r.hours }),
                    {},
                  ),
                ).map(([source, hours]) => (
                  <li key={source} className="flex justify-between">
                    <span>{CREDIT_SOURCE[source as keyof typeof CREDIT_SOURCE] ?? source}</span>
                    <span className="font-num">{hours.toFixed(1)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))
      )}
    </section>
  );
}
