'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ResponseData } from '@xmarching/api-types';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { Empty, ErrorState, LoginCard, Skeleton } from '@/components/States';
import { EvidencePicker, type Uploaded } from '@/components/records/Evidence';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import { DAY } from '@/lib/records';
import { useMe } from '@/lib/session';

type Case = ResponseData<'/api/v1/me/moderation-cases', 'get'>['items'][number];
type Sanction = ResponseData<'/api/v1/me/sanctions', 'get'>['items'][number];

const TRIGGER: Record<Case['trigger'], string> = {
  MACHINE: '机器检测',
  REPORT: '有人举报',
  RULE: '社区规则',
  KEYWORD: '关键词',
  RESULTS_COOLDOWN: '成绩公布后的冷静期',
  NEW_USER: '新账号的内容先审核',
  MINOR_AUDIENCE: '面向未成年人的内容先审核',
};

const DECISION: Record<NonNullable<Case['decision']>, string> = {
  APPROVE: '已通过',
  HIDE: '已隐藏',
  REMOVE: '已删除',
  WARN: '警告',
  MUTE: '禁言',
  BAN: '封禁',
  ESCALATE: '转交复核',
};

const APPEAL: Record<string, string> = {
  PENDING: '申诉处理中',
  UPHELD: '申诉后维持原处理',
  OVERTURNED: '申诉成立，已改判',
  CANCELLED: '申诉已撤回',
};

const LEVEL: Record<Sanction['level'], string> = {
  WARN: '警告',
  LIMIT: '限制发言',
  MUTE: '禁言',
  BAN: '封禁',
};

const TIME = new Intl.DateTimeFormat('zh-CN', {
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Shanghai',
});

/**
 * 审核与申诉（09 §4.4、10 号计划 WP2.2）：我的内容为什么在审核、被怎么处理、哪项处罚还在生效；
 * 对处理结果不服可以申诉一次，附说明和证明。
 */
export function ModerationView() {
  const { me, loading } = useMe();
  const cases = useQuery({
    queryKey: ['my-cases'],
    queryFn: () =>
      call(() => api.GET('/api/v1/me/moderation-cases', { params: { query: { pageSize: 50 } } })),
    enabled: Boolean(me),
  });
  const sanctions = useQuery({
    queryKey: ['my-sanctions'],
    queryFn: () =>
      call(() => api.GET('/api/v1/me/sanctions', { params: { query: { pageSize: 20 } } })),
    enabled: Boolean(me),
  });
  const active = (sanctions.data?.items ?? []).filter((s) => s.active);
  // 被替换的旧版本（删除、重发）不再列出
  const items = (cases.data?.items ?? []).filter((c) => c.status !== 'SUPERSEDED');

  return (
    <main className="pb-10">
      <AppBar title="审核与申诉" back="/me" />
      {loading ? (
        <Skeleton />
      ) : !me ? (
        <LoginCard body="登录后查看你的内容审核记录，对处理结果可以申诉。" />
      ) : cases.isPending ? (
        <Skeleton rows={3} />
      ) : cases.isError ? (
        <ErrorState error={cases.error} retry={() => void cases.refetch()} />
      ) : (
        <>
          {active.length > 0 && (
            <section className="px-4 pt-4">
              <h2 className="title text-[1.0625rem]">生效中的处罚</h2>
              <ul className="mt-2 space-y-2">
                {active.map((s) => (
                  <li key={s.id} className="rounded-[4px] bg-zhu/10 px-4 py-3 text-sm">
                    <b className="text-zhu">{LEVEL[s.level]}</b>
                    <span className="ml-2">
                      {s.scopeType === 'PLATFORM' ? '全站' : '这个分区'}
                      {s.until ? `，到 ${TIME.format(new Date(s.until))}` : '，没有期限'}
                    </span>
                    <p className="mt-1 text-muted">原因：{s.reason}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {items.length ? (
            <section className="px-4 pt-4">
              <h2 className="title text-[1.0625rem]">审核记录</h2>
              <ul className="mt-2 space-y-2">
                {items.map((c) => (
                  <CaseRow key={c.id} item={c} />
                ))}
              </ul>
            </section>
          ) : (
            !active.length && (
              <Empty
                title="没有审核记录"
                body="你发的内容需要审核、被举报或被处理时，会在这里说明原因；对处理结果可以申诉。"
              />
            )
          )}
        </>
      )}
    </main>
  );
}

function CaseRow({ item }: { item: Case }) {
  const [open, setOpen] = useState(false);
  const decided = item.status === 'DECIDED' && item.decision;
  const canAppeal =
    !item.appealStatus &&
    item.decision !== 'APPROVE' &&
    (Boolean(item.decision) || item.trigger === 'REPORT');
  return (
    <li id={item.id} className="card-flat px-4 py-3 text-sm">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 line-clamp-2 leading-relaxed">{item.original || '（内容已删除）'}</p>
        <span
          className={
            decided
              ? item.decision === 'APPROVE'
                ? 'shrink-0 font-semibold text-lv-deep'
                : 'shrink-0 font-semibold text-zhu'
              : 'shrink-0 font-semibold text-teng-deep'
          }
        >
          {decided ? DECISION[item.decision!] : '审核中'}
        </span>
      </div>
      <p className="mt-1 text-xs text-muted">
        {TRIGGER[item.trigger]}
        {!decided && ` · 预计 ${TIME.format(new Date(item.slaDueAt))} 前处理`}
        {item.decidedAt && ` · ${DAY.format(new Date(item.decidedAt))} 处理`}
      </p>
      {item.reason && <p className="mt-1 text-xs">原因：{item.reason}</p>}
      {item.appealStatus && (
        <p className="mt-1 text-xs font-semibold text-navy">
          {APPEAL[item.appealStatus] ?? item.appealStatus}
        </p>
      )}
      <div className="mt-1 flex gap-4">
        {item.targetType === 'POST' && item.decision !== 'REMOVE' && (
          <Link
            href={`/community/q/${item.targetId}`}
            className="h-8 text-xs leading-8 text-navy underline underline-offset-2"
          >
            查看内容
          </Link>
        )}
        {canAppeal && !open && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="h-8 text-xs font-semibold text-navy underline underline-offset-2"
          >
            申诉
          </button>
        )}
      </div>
      {open && <AppealForm caseId={item.id} onClose={() => setOpen(false)} />}
    </li>
  );
}

function AppealForm({ caseId, onClose }: { caseId: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const key = useRef(idempotencyKey());
  const [text, setText] = useState('');
  const [files, setFiles] = useState<Uploaded[]>([]);
  const send = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/moderation-cases/{id}/appeal', {
          params: { path: { id: caseId }, header: { 'Idempotency-Key': key.current } },
          body: {
            text: text.trim(),
            ...(files.length ? { evidenceFileIds: files.map((f) => f.id) } : {}),
          },
        }),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['my-cases'] });
      onClose();
    },
  });
  return (
    <div className="mt-2 rounded-[4px] bg-surface px-3 py-3">
      <textarea
        value={text}
        onChange={(event) => setText(event.target.value)}
        rows={3}
        maxLength={2000}
        aria-label="申诉理由"
        placeholder="说明为什么这样处理不合适，例如这句话前后在说什么、哪个词被误判了。每条只能申诉一次。"
        className="block w-full rounded-[3px] bg-card px-3 py-2 text-base"
      />
      <div className="mt-2">
        <EvidencePicker files={files} onChange={setFiles} />
      </div>
      {send.isError && <p className="mt-2 text-sm text-zhu">{errorText(send.error)}</p>}
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          disabled={!text.trim() || send.isPending}
          onClick={() => send.mutate()}
          className="btn btn-flag btn-sm disabled:opacity-50"
        >
          提交申诉
        </button>
        <button type="button" onClick={onClose} className="btn btn-ghost btn-sm">
          取消
        </button>
      </div>
    </div>
  );
}
