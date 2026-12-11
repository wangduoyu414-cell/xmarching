'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, type ResponseData } from '@xmarching/api-types';
import { clsx } from 'clsx';
import {
  CheckCircle2,
  Clock,
  ImageOff,
  RefreshCw,
  ShieldAlert,
  TriangleAlert,
  UserRound,
} from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { type CSSProperties, type FormEvent, useEffect, useId, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { Empty, ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call, DISABLED_NAME, errorText, idempotencyKey } from '@/lib/client';
import { type Space, useSpaces } from '@/lib/community';
import {
  DECISIONS,
  dueInfo,
  escalatedText,
  excerpt,
  isEscalated,
  machineText,
  type ModCase,
  type ModDecision,
  REASON_MAX,
  reasonOk,
  REPORTS_HOT,
  sanctionSummary,
  sortCases,
  TARGET_TEXT,
  TRIGGER_TEXT,
  waitedText,
} from '@/lib/moderation-review';
import { useMe } from '@/lib/session';

type CasePage = ResponseData<'/api/v1/spaces/{spaceId}/moderation-cases', 'get'>;
type Notice = { tone: 'ok' | 'warn'; text: string };

/** 这几种错误说明列表已经过时（别的版主处理了、内容改了、我不再是版主），刷新后在顶部说明 */
const STALE = new Set(['VERSION_CONFLICT', 'INVALID_STATE_TRANSITION', 'NOT_FOUND', 'FORBIDDEN']);

function decideError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'VERSION_CONFLICT')
      return '内容刚被改过，或另一位版主刚处理过；列表已刷新，请看最新内容再决定。';
    if (error.code === 'INVALID_STATE_TRANSITION')
      return '已经被处理过，或发布人的账号已停用、不能通过；列表已刷新。';
    if (error.code === 'NOT_FOUND') return '已经不在待审里了；列表已刷新。';
    if (error.code === 'FORBIDDEN') return '你现在不是这个分区的版主了，处理没有生效。';
    if (error.code === 'VALIDATION_FAILED') return '理由里不能有网页代码或脚本链接，改一下再提交。';
  }
  return errorText(error);
}

/** 每分钟刷新一次“还剩多久 / 已超时多久” */
function useNow(step = 60_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), step);
    return () => window.clearInterval(timer);
  }, [step]);
  return now;
}

/**
 * 分区版主审核（B16，`/learn/community/s/[code]/review`）：手机优先，一条一张卡，超时的标红排在最前。
 * 通过、隐藏、上报平台都要写理由，提交时带 version，两位版主同时处理同一条时后到的会被拦下。
 */
export function ModerationQueue({ code }: { code: string }) {
  const { me, loading } = useMe();
  const spaces = useSpaces(me);
  const space = spaces.data?.find((s) => s.code === code);

  if (loading || (me && spaces.isPending)) return <Skeleton rows={4} />;
  if (!me) return <LoginCard body="登录后处理你负责分区的待审内容。" />;
  return (
    <main className="pb-10">
      <AppBar title="版主审核" back={`/community/s/${code}`} />
      {spaces.isError ? (
        <ErrorState error={spaces.error} retry={() => void spaces.refetch()} />
      ) : !space ? (
        <Empty title="进不了这个讨论区" body="可能已经归档，或者你不在这个乐团、学校里了。" />
      ) : !space.canModerate ? (
        <Empty
          art="lost"
          title="你不是这个分区的版主"
          body="版主由平台在后台给认证老师授权。刚授权的话，稍后刷新再看。"
          action={
            <Link href={`/community/s/${code}`} className="btn btn-ghost btn-sm">
              回到讨论区
            </Link>
          }
        />
      ) : (
        <Queue space={space} />
      )}
    </main>
  );
}

function Queue({ space }: { space: Space }) {
  const queryClient = useQueryClient();
  const now = useNow();
  const [notice, setNotice] = useState<Notice | null>(null);
  const listKey = ['moderation-cases', space.id, 'list'];
  const cases = useQuery({
    queryKey: listKey,
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/spaces/{spaceId}/moderation-cases', {
          params: { path: { spaceId: space.id }, query: { pageSize: 100 } },
        }),
      ),
    staleTime: 30_000,
  });

  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: ['moderation-cases', space.id] });

  const settle = (c: ModCase, decision: ModDecision, updated: ModCase) => {
    queryClient.setQueryData<CasePage>(listKey, (old) =>
      !old
        ? old
        : decision === 'ESCALATE'
          ? { ...old, items: old.items.map((x) => (x.id === c.id ? updated : x)) }
          : {
              ...old,
              total: Math.max(0, old.total - 1),
              items: old.items.filter((x) => x.id !== c.id),
            },
    );
    const done = DECISIONS.find((d) => d.key === decision)?.done ?? '已处理';
    setNotice({ tone: 'ok', text: `${done}：${excerpt(c.original)}` });
    refresh();
    void queryClient.invalidateQueries({ queryKey: ['space-posts', space.code] });
  };

  const stale = (c: ModCase, error: unknown) => {
    setNotice({ tone: 'warn', text: `「${excerpt(c.original, 16)}」${decideError(error)}` });
    refresh();
    if (error instanceof ApiError && error.code === 'FORBIDDEN')
      void queryClient.invalidateQueries({ queryKey: ['spaces'] });
  };

  if (cases.isPending) return <Skeleton rows={3} />;
  if (cases.isError) return <ErrorState error={cases.error} retry={() => void cases.refetch()} />;

  const sorted = sortCases(cases.data.items);
  const open = sorted.filter((c) => !isEscalated(c));
  const escalated = sorted.filter((c) => isEscalated(c));
  const overdue = open.filter((c) => dueInfo(c.slaDueAt, now).overdue).length;
  const listed = cases.data.items.length;

  const rules =
    '超时的标红，排在最前。版主可以通过、隐藏或上报平台；警告、禁言等处罚由平台运营决定。';
  const truncated =
    cases.data.total > listed ? `先列出最早的 ${listed} 条，处理完会接着显示。` : null;
  const refreshButton = (
    <button
      type="button"
      aria-label="刷新待审列表"
      onClick={refresh}
      disabled={cases.isFetching}
      className="-mr-2 grid size-11 shrink-0 place-items-center text-navy"
    >
      <RefreshCw
        aria-hidden="true"
        className={clsx('size-5', cases.isFetching && 'animate-spin')}
      />
    </button>
  );

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start lg:gap-6">
      <div className="min-w-0">
        {/* 手机：分区名、计数和须知在列表上方；桌面放到右侧的概况卡 */}
        <div className="lg:hidden">
          <div className="flex items-start gap-2 px-4 pt-3">
            <div className="min-w-0 flex-1">
              <p className="title text-base">{space.name}</p>
              <p className="mt-1 text-sm text-muted">
                {/* 数字和量词不拆到两行 */}
                {open.length ? (
                  <>
                    <span className="whitespace-nowrap">
                      待你处理 <b className="font-semibold text-ink">{open.length}</b> 条
                    </span>
                    {overdue > 0 && (
                      <>
                        ，其中{' '}
                        <b className="whitespace-nowrap font-semibold text-zhu">
                          {overdue} 条已超时
                        </b>
                      </>
                    )}
                  </>
                ) : (
                  '你这边都处理完了'
                )}
                {escalated.length > 0 && (
                  <>
                    ；<span className="whitespace-nowrap">已上报平台 {escalated.length} 条</span>
                  </>
                )}
                {truncated && `（${truncated}）`}
              </p>
            </div>
            {refreshButton}
          </div>
          <p className="px-4 pt-1 text-xs leading-relaxed text-faint">{rules}</p>
        </div>

        <p
          role="status"
          className={clsx(
            notice
              ? 'mx-4 mt-3 flex items-start gap-2 rounded-[4px] px-3 py-2.5 text-sm font-semibold'
              : 'sr-only',
            notice?.tone === 'ok' && 'bg-lv-soft text-lv-deep',
            notice?.tone === 'warn' && 'bg-teng-soft text-teng-deep',
          )}
        >
          {notice &&
            (notice.tone === 'ok' ? (
              <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            ) : (
              <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            ))}
          <span className="min-w-0">{notice?.text}</span>
        </p>

        {open.length === 0 && escalated.length === 0 ? (
          <Empty
            art="success"
            title="都审完了"
            body="新的待审内容会出现在这里，社区首页也会提醒你。"
            action={
              <Link href={`/community/s/${space.code}`} className="btn btn-ghost btn-sm">
                回到讨论区
              </Link>
            }
          />
        ) : (
          <>
            {open.length > 0 && (
              <ul className="mt-3 space-y-3 px-4">
                {open.map((c) => (
                  <li key={c.id}>
                    <CaseCard
                      c={c}
                      spaceId={space.id}
                      now={now}
                      onSettled={settle}
                      onStale={stale}
                      onExpired={refresh}
                    />
                  </li>
                ))}
              </ul>
            )}
            {escalated.length > 0 && (
              <section aria-labelledby="escalated-title" className="px-4 pt-6">
                <h2 id="escalated-title" className="title text-sm text-navy">
                  已上报平台，等平台处理（{escalated.length}）
                </h2>
                <p className="mt-1 text-xs text-faint">平台处理前，你也可以自己通过或隐藏。</p>
                <ul className="mt-2.5 space-y-3">
                  {escalated.map((c) => (
                    <li key={c.id}>
                      <CaseCard
                        c={c}
                        spaceId={space.id}
                        now={now}
                        onSettled={settle}
                        onStale={stale}
                        onExpired={refresh}
                      />
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>

      <aside aria-label="审核概况" className="hidden pr-4 pt-3 lg:sticky lg:top-16 lg:block">
        <section className="card px-4 py-4">
          <div className="flex items-start gap-2">
            <p className="title min-w-0 flex-1 truncate pt-2.5 text-base">{space.name}</p>
            {refreshButton}
          </div>
          <dl className="mt-1 grid grid-cols-3 text-center">
            <Stat label="待你处理" value={open.length} />
            <Stat label="已超时" value={overdue} hot={overdue > 0} />
            <Stat label="已上报平台" value={escalated.length} />
          </dl>
          {truncated && <p className="mt-2 text-xs text-muted">{truncated}</p>}
          <p className="mt-3 border-t border-line pt-3 text-xs leading-relaxed text-muted">
            {rules}理由发布人在“审核与申诉”里看得到。
          </p>
        </section>
      </aside>
    </div>
  );
}

function Stat({ label, value, hot = false }: { label: string; value: number; hot?: boolean }) {
  return (
    <div className="py-1.5">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={clsx('title mt-0.5 text-2xl tabular-nums', hot ? 'text-zhu' : 'text-ink')}>
        {value}
      </dd>
    </div>
  );
}

function CaseCard({
  c,
  spaceId,
  now,
  onSettled,
  onStale,
  onExpired,
}: {
  c: ModCase;
  spaceId: string;
  now: number;
  onSettled: (c: ModCase, decision: ModDecision, updated: ModCase) => void;
  onStale: (c: ModCase, error: unknown) => void;
  onExpired: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [picked, setPicked] = useState<ModDecision | null>(null);
  const [zoom, setZoom] = useState<number | null>(null);
  const escalated = isEscalated(c);
  const due = dueInfo(c.slaDueAt, now);
  const late = due.overdue && !escalated;
  const long = c.original.length > 140 || c.original.split('\n').length > 6;
  const machine = machineText(c.machineVerdict);
  const history = sanctionSummary(c.authorSanctions);
  const choices = DECISIONS.filter((d) => !(escalated && d.key === 'ESCALATE'));
  const images = c.images.flatMap((img) => (img.url ? [{ id: img.id, url: img.url }] : []));
  const what = TARGET_TEXT[c.targetType] ?? '内容';
  const waited = waitedText(c.createdAt, now);
  const escalatedWhen = escalated ? escalatedText(c.escalatedAt, now) : '';

  return (
    <article
      aria-label={`${what}：${excerpt(c.original, 40)}`}
      className={clsx(
        'card-flat py-3.5 pr-4',
        late ? 'border-l-[3px] border-zhu pl-[13px]' : 'pl-4',
      )}
    >
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        <span className="rounded-[3px] bg-surface px-1.5 py-0.5 font-semibold text-navy">
          {TRIGGER_TEXT[c.trigger] ?? '待审'}
        </span>
        <span className="text-faint">{what}</span>
        <span
          className={clsx(
            'ml-auto inline-flex items-center gap-1',
            escalated
              ? 'font-semibold text-teng-text'
              : late
                ? 'font-semibold text-zhu'
                : 'text-muted',
          )}
        >
          {escalated ? (
            <>
              <ShieldAlert aria-hidden="true" className="size-3.5" />
              已上报平台
            </>
          ) : (
            <>
              <Clock aria-hidden="true" className="size-3.5" />
              {due.text}
            </>
          )}
        </span>
      </p>

      <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
        {c.author && (
          <span className="inline-flex min-w-0 items-center gap-1">
            <UserRound aria-hidden="true" className="size-3.5 shrink-0" />
            <span
              className={clsx(
                'truncate',
                c.author.name !== DISABLED_NAME && 'font-semibold text-ink',
              )}
            >
              {c.author.name}
            </span>
            {c.author.isMinor && (
              <span className="tag" style={{ '--tag': 'var(--color-teng-text)' } as CSSProperties}>
                未成年
              </span>
            )}
          </span>
        )}
        {c.reportCount > 0 && (
          <span className={clsx(c.reportCount >= REPORTS_HOT && 'font-semibold text-zhu')}>
            被举报 {c.reportCount} 次
          </span>
        )}
        {waited && <span>{waited}</span>}
      </p>

      <p
        className={clsx(
          'mt-2 whitespace-pre-wrap break-words text-[0.9375rem] leading-relaxed text-ink',
          long && !expanded && 'line-clamp-6',
        )}
      >
        {c.original}
      </p>
      {long && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
          className="mt-1 h-8 text-sm font-semibold text-navy"
        >
          {expanded ? '收起' : '展开全文'}
        </button>
      )}

      {images.length > 0 && (
        <>
          <ul aria-label="附带的图片" className="mt-2.5 flex flex-wrap gap-2">
            {images.map((img, i) => (
              <li key={img.id}>
                <Thumb
                  key={img.url}
                  url={img.url}
                  label={`第 ${i + 1} 张图`}
                  active={zoom === i}
                  onOpen={() => setZoom(zoom === i ? null : i)}
                  onExpired={onExpired}
                />
              </li>
            ))}
          </ul>
          {zoom !== null && images[zoom] && (
            <figure className="mt-2">
              {/* 签名链接一分钟后失效：放大用页面里已经加载的同一张图，不另开新标签；也不走图片优化 */}
              <Image
                src={images[zoom].url}
                alt={`第 ${zoom + 1} 张图（放大）`}
                width={1280}
                height={960}
                unoptimized
                className="h-auto max-h-[70vh] w-full rounded-[4px] bg-surface object-contain"
              />
              <figcaption className="mt-1 text-right">
                <button
                  type="button"
                  onClick={() => setZoom(null)}
                  className="h-8 text-sm font-semibold text-navy"
                >
                  收起大图
                </button>
              </figcaption>
            </figure>
          )}
        </>
      )}

      {(machine || escalated || history) && (
        <div className="mt-2.5 space-y-1 text-xs leading-relaxed">
          {machine && <p className="text-muted">{machine}</p>}
          {escalated && (
            <p className="text-teng-text">
              上报理由：{c.reason}
              {escalatedWhen && `（${escalatedWhen}）`}
            </p>
          )}
          {history && <p className="font-semibold text-zhu">{history}</p>}
        </div>
      )}

      {picked ? (
        <DecisionForm
          c={c}
          spaceId={spaceId}
          decision={picked}
          onCancel={() => setPicked(null)}
          onDone={(updated) => {
            setPicked(null);
            onSettled(c, picked, updated);
          }}
          onStale={onStale}
        />
      ) : (
        <div
          className={clsx(
            'mt-3 grid gap-2',
            // 桌面上按钮不必撑满整张卡
            choices.length === 3 ? 'grid-cols-3 lg:max-w-md' : 'grid-cols-2 lg:max-w-[18.5rem]',
          )}
        >
          {choices.map((d) => (
            <button
              key={d.key}
              type="button"
              onClick={() => setPicked(d.key)}
              className={clsx(
                'btn px-2',
                d.key === 'APPROVE' ? 'btn-navy' : 'btn-ghost',
                d.key === 'HIDE' && 'text-zhu shadow-[inset_0_0_0_1px_var(--color-zhu)]',
              )}
            >
              {d.label}
            </button>
          ))}
        </div>
      )}
    </article>
  );
}

function Thumb({
  url,
  label,
  active,
  onOpen,
  onExpired,
}: {
  url: string;
  label: string;
  active: boolean;
  onOpen: () => void;
  onExpired: () => void;
}) {
  const [broken, setBroken] = useState(false);
  if (broken)
    return (
      <button
        type="button"
        onClick={onExpired}
        className="grid size-20 place-items-center rounded-[4px] bg-surface px-1 text-center text-[0.6875rem] leading-tight text-muted"
      >
        <span>
          <ImageOff aria-hidden="true" className="mx-auto mb-1 size-4" />
          图片链接过期，点这里刷新
        </span>
      </button>
    );
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={`${label}，点一下${active ? '收起' : '放大'}`}
      onClick={onOpen}
      className={clsx(
        'relative block size-20 overflow-hidden rounded-[4px]',
        active ? 'shadow-[0_0_0_2px_var(--color-navy)]' : 'shadow-[0_0_0_1px_var(--color-line)]',
      )}
    >
      {/* 私有签名链接一分钟内有效，原样加载，不走图片优化 */}
      <Image
        src={url}
        alt=""
        fill
        sizes="80px"
        unoptimized
        onError={() => setBroken(true)}
        className="object-cover"
      />
    </button>
  );
}

function DecisionForm({
  c,
  spaceId,
  decision,
  onCancel,
  onDone,
  onStale,
}: {
  c: ModCase;
  spaceId: string;
  decision: ModDecision;
  onCancel: () => void;
  onDone: (updated: ModCase) => void;
  onStale: (c: ModCase, error: unknown) => void;
}) {
  const d = DECISIONS.find((x) => x.key === decision) ?? DECISIONS[0];
  const fieldId = useId();
  const [reason, setReason] = useState(decision === 'APPROVE' ? d.reasons[0] : '');
  const send = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/spaces/{spaceId}/moderation-cases/{id}/decide', {
          params: { path: { spaceId, id: c.id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { decision, reason: reason.trim(), version: c.version },
        }),
      ),
    onSuccess: (updated) => onDone(updated),
    onError: (error) => {
      if (error instanceof ApiError && STALE.has(error.code)) onStale(c, error);
    },
  });
  const ready = reasonOk(reason) && !send.isPending;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (ready) send.mutate();
  };

  return (
    <form
      onSubmit={submit}
      aria-label={`${d.label}这条${TARGET_TEXT[c.targetType] ?? '内容'}`}
      className="mt-3 border-t border-line pt-3"
    >
      <p className="text-sm leading-relaxed">
        <b className="font-semibold text-ink">{d.label}：</b>
        <span className="text-muted">{d.effect}</span>
      </p>
      <div role="group" aria-label="常用理由" className="mt-2 flex flex-wrap gap-1.5">
        {d.reasons.map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={reason.trim() === r}
            onClick={() => setReason(r)}
            className={clsx(
              'h-9 rounded-[3px] px-3 text-sm font-semibold',
              reason.trim() === r
                ? 'bg-navy text-white'
                : 'bg-card text-muted shadow-[0_0_0_1px_var(--color-line)]',
            )}
          >
            {r}
          </button>
        ))}
      </div>
      <label htmlFor={fieldId} className="mt-2.5 block text-sm font-semibold">
        理由<span className="ml-1.5 text-xs font-normal text-faint">必填，发布人能看到</span>
      </label>
      <textarea
        id={fieldId}
        rows={2}
        maxLength={REASON_MAX}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        placeholder="点上面的常用理由，或写一句为什么这样处理"
        className="mt-1 block w-full rounded-[3px] bg-surface px-3 py-2 text-base font-normal"
      />
      {/* 列表过时的错误也在顶部说明；这条若还在列表里（比如只是被改过），按钮旁边也要看得到 */}
      {send.isError && (
        <p role="alert" className="mt-2 text-sm text-zhu">
          {decideError(send.error)}
        </p>
      )}
      <div className="mt-3 flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          disabled={send.isPending}
          className="h-11 px-3 text-sm font-semibold text-muted"
        >
          取消
        </button>
        <button
          type="submit"
          disabled={!ready}
          className={clsx(
            'btn disabled:opacity-50',
            decision === 'HIDE' ? 'bg-zhu text-white' : 'btn-navy',
          )}
        >
          {send.isPending ? '提交中…' : d.confirm}
        </button>
      </div>
    </form>
  );
}
