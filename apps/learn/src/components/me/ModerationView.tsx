'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, type ResponseData } from '@xmarching/api-types';
import Link from 'next/link';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { AppBar } from '@/components/AppBar';
import { Empty, ErrorState, LoginCard, Skeleton } from '@/components/States';
import { EvidencePicker, type Uploaded } from '@/components/records/Evidence';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import { useFeatures } from '@/lib/features';
import { DAY } from '@/lib/records';
import { useMe } from '@/lib/session';

type CasePage = ResponseData<'/api/v1/me/moderation-cases', 'get'>;
type Case = CasePage['items'][number];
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

const TrackAppeal = createContext<(() => () => void) | null>(null);

function watchTarget(update: () => void) {
  window.addEventListener('hashchange', update);
  window.addEventListener('popstate', update);
  return () => {
    window.removeEventListener('hashchange', update);
    window.removeEventListener('popstate', update);
  };
}

const listAnchor = 'moderation-cases';
const caseIdPattern = /^[A-Za-z0-9_-]{1,64}$/;
const currentHash = () => window.location.hash.slice(1);
const noHash = () => '';

export function ModerationView() {
  const { me, loading } = useMe();
  const hash = useSyncExternalStore(watchTarget, currentHash, noHash);
  const target = hash === listAnchor ? '' : hash;
  return (
    <main className="pb-10">
      <AppBar title="审核与申诉" back="/me" />
      {loading ? (
        <Skeleton />
      ) : !me ? (
        <LoginCard
          body="登录后查看你的内容审核记录，对处理结果可以申诉。"
          returnPath={caseIdPattern.test(target) ? '/me/moderation#' + target : '/me/moderation'}
        />
      ) : (
        <CaseHistory key={me.id} owner={me.id} target={target} />
      )}
    </main>
  );
}

function Pager({
  label,
  result: { page, pageSize, total },
  select,
  editing,
}: {
  label: string;
  result: Pick<CasePage, 'page' | 'pageSize' | 'total'>;
  select: (page: number) => void;
  editing?: boolean;
}) {
  const last = Math.max(1, Math.ceil(total / pageSize));
  if (last === 1 && page === 1) return null;
  return (
    <nav
      aria-label={label + '翻页'}
      className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm text-navy"
    >
      <button
        type="button"
        disabled={editing || page <= 1}
        onClick={() => select(Math.min(page - 1, last))}
        className="min-h-11 font-semibold disabled:text-faint"
      >
        {page > last ? '回到末页' : '上一页'}
      </button>
      <span role="status" className="text-muted tabular-nums">
        {page > last ? '当前页已无记录' : `${page} / ${last} 页`} · 共 {total} 条
      </span>
      <button
        type="button"
        disabled={editing || page >= last}
        onClick={() => select(page + 1)}
        className="min-h-11 font-semibold disabled:text-faint"
      >
        下一页
      </button>
      {editing && <p className="w-full text-muted">请先提交或取消已打开的申诉，再翻页。</p>}
    </nav>
  );
}

function ActiveSanctions({ owner, editing }: { owner: string; editing: boolean }) {
  const [page, setPage] = useState(1);
  const heading = useRef<HTMLHeadingElement>(null);
  const sanctions = useQuery({
    queryKey: ['my-sanctions', owner, 'ACTIVE', page],
    queryFn: ({ signal }) =>
      call(() =>
        api.GET('/api/v1/me/sanctions', {
          params: { query: { status: 'ACTIVE', page, pageSize: 20 } },
          signal,
        }),
      ),
    refetchOnWindowFocus: true,
  });
  if (sanctions.isSuccess && sanctions.data.total === 0 && page === 1) return null;
  return (
    <section className="px-4 pt-4">
      <h2 ref={heading} className="title scroll-mt-16 text-[1.0625rem] lg:scroll-mt-32">
        生效中的处罚
      </h2>
      {sanctions.isPending ? (
        <Skeleton rows={1} />
      ) : sanctions.isError ? (
        <div className="mt-2 rounded-[4px] bg-surface px-4 py-3 text-sm">
          <p role="alert">处罚记录读取失败。{errorText(sanctions.error)}</p>
          <button
            type="button"
            className="btn btn-ghost btn-sm mt-2"
            onClick={() => void sanctions.refetch()}
          >
            重试读取处罚
          </button>
        </div>
      ) : (
        <>
          {editing && (
            <p className="mt-2 text-xs text-muted">提交或取消当前申诉后可查看关联审核记录。</p>
          )}
          <ul className="mt-2 space-y-2">
            {sanctions.data.items
              .filter((s) => s.active)
              .map((s) => (
                <li key={s.id} className="rounded-[4px] bg-zhu/10 px-4 py-3 text-sm">
                  <b className="text-zhu">{LEVEL[s.level]}</b>
                  <span className="ml-2">
                    {s.scopeType === 'PLATFORM' ? '全站' : '这个分区'}
                    {s.until ? `，到 ${TIME.format(new Date(s.until))}` : '，没有期限'}
                  </span>
                  <p className="mt-1 text-muted whitespace-pre-wrap [overflow-wrap:anywhere]">
                    原因：{s.reason}
                  </p>
                  {!editing && (
                    <a
                      href={'#' + s.caseId}
                      className="inline-flex min-h-11 items-center font-semibold text-navy underline underline-offset-2"
                    >
                      查看审核记录
                    </a>
                  )}
                </li>
              ))}
          </ul>
          <Pager
            label="生效处罚"
            result={sanctions.data}
            select={(next) => {
              heading.current?.scrollIntoView({ block: 'start' });
              setPage(next);
            }}
          />
        </>
      )}
    </section>
  );
}

function LinkedCase({
  owner,
  target,
  match,
  loadingPage,
  editing,
}: {
  owner: string;
  target: string;
  match?: Case;
  loadingPage: boolean;
  editing: boolean;
}) {
  const panel = useRef<HTMLElement>(null);
  const focused = useRef('');
  const valid = caseIdPattern.test(target);
  const detail = useQuery({
    queryKey: ['my-cases', owner, 'detail', target],
    queryFn: ({ signal }) =>
      call(() =>
        api.GET('/api/v1/me/moderation-cases/{id}', { params: { path: { id: target } }, signal }),
      ),
    enabled: valid && !match && !loadingPage,
    refetchOnWindowFocus: !editing,
    refetchOnReconnect: !editing,
    staleTime: 0,
  });
  const item = match ?? (detail.isSuccess ? detail.data : undefined);
  const pending = valid && !item && (loadingPage || detail.isPending);
  const unavailable =
    !valid || (detail.error instanceof ApiError && [403, 404, 410].includes(detail.error.status));
  useEffect(() => {
    if (pending || focused.current === target) return;
    focused.current = target;
    panel.current?.focus({ preventScroll: true });
    panel.current?.scrollIntoView({ block: 'start' });
  }, [target, pending]);
  return (
    <section ref={panel} tabIndex={-1} className="scroll-mt-16 px-4 pt-4 lg:scroll-mt-32">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="title text-[1.0625rem]">指定的审核记录</h2>
        {editing ? (
          <span className="text-sm text-muted">提交或取消申诉后可返回列表。</span>
        ) : (
          <a
            href={'#' + listAnchor}
            className="inline-flex min-h-11 items-center text-sm font-semibold text-navy underline underline-offset-2"
          >
            返回审核列表
          </a>
        )}
      </div>
      {pending ? (
        <Skeleton rows={1} />
      ) : item ? (
        item.status === 'SUPERSEDED' ? (
          <p className="mt-2 text-sm text-muted" role="status">
            原内容已更新或删除，这条记录不再受理申诉。
          </p>
        ) : (
          <ul className="mt-2 border-l-[3px] border-teng">
            <CaseRow key={item.id} item={item} editing={editing} />
          </ul>
        )
      ) : unavailable ? (
        <p className="mt-2 text-sm text-muted" role="alert">
          记录不存在或当前账号无权查看。
        </p>
      ) : (
        <ErrorState error={detail.error} retry={() => void detail.refetch()} />
      )}
    </section>
  );
}

function CaseHistory({ owner, target }: { owner: string; target: string }) {
  const [page, setPage] = useState(1);
  const [openForms, setOpenForms] = useState(0);
  const trackAppeal = useCallback(() => {
    setOpenForms((count) => count + 1);
    return () => setOpenForms((count) => count - 1);
  }, []);
  const editing = openForms > 0;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (target || currentHash() !== listAnchor) return;
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'start' });
  }, [target]);
  const cases = useQuery({
    queryKey: ['my-cases', owner, 'pages', page],
    queryFn: ({ signal }) =>
      call(() =>
        api.GET('/api/v1/me/moderation-cases', {
          params: { query: { page, pageSize: 50 } },
          signal,
        }),
      ),
    refetchOnWindowFocus: !editing,
    refetchOnReconnect: !editing,
  });
  const rows = cases.isSuccess ? cases.data.items : [];
  const match = rows.find((row) => row.id === target);
  const items = rows.filter((row) => row.status !== 'SUPERSEDED' && row.id !== target);
  return (
    <TrackAppeal value={trackAppeal}>
      {target && (
        <LinkedCase
          owner={owner}
          target={target}
          match={match}
          loadingPage={cases.isPending}
          editing={editing}
        />
      )}
      <ActiveSanctions owner={owner} editing={editing} />
      <section className="px-4 pt-4">
        <h2
          ref={heading}
          id={listAnchor}
          tabIndex={-1}
          className="title scroll-mt-16 text-[1.0625rem] lg:scroll-mt-32"
        >
          审核记录
        </h2>
        {cases.isPending ? (
          <Skeleton rows={3} />
        ) : cases.isError ? (
          <ErrorState error={cases.error} retry={() => void cases.refetch()} />
        ) : (
          <>
            {items.length ? (
              <ul className="mt-2 space-y-2">
                {items.map((c) => (
                  <CaseRow key={c.id} item={c} editing={editing} />
                ))}
              </ul>
            ) : cases.data.total === 0 && page === 1 ? (
              <Empty title="没有审核记录" body="内容审核、举报和处理结果会显示在这里。" />
            ) : (
              <p role="status" className="mt-2 text-sm text-muted">
                {match && match.status !== 'SUPERSEDED'
                  ? '本页可见的审核记录已在上方显示。'
                  : rows.length
                    ? '本页只有已被替换的旧稿。'
                    : '本页暂无记录。'}
              </p>
            )}
            <Pager
              label="审核记录"
              result={cases.data}
              editing={editing}
              select={(next) => {
                heading.current?.scrollIntoView({ block: 'start' });
                setPage(next);
              }}
            />
          </>
        )}
      </section>
    </TrackAppeal>
  );
}

function CaseRow({ item, editing }: { item: Case; editing: boolean }) {
  const [open, setOpen] = useState(false);
  const decided = item.status === 'DECIDED' && item.decision;
  const canAppeal = item.canAppeal === true && !item.appealStatus;
  return (
    <li id={item.id} className="card-flat scroll-mt-16 px-4 py-3 text-sm lg:scroll-mt-32">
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
          {decided ? DECISION[item.decision!] : canAppeal ? '已隐藏，待复核' : '审核中'}
        </span>
      </div>
      <p className="mt-1 text-xs text-muted">
        {TRIGGER[item.trigger]}
        {!decided && ` · 预计 ${TIME.format(new Date(item.slaDueAt))} 前处理`}
        {item.decidedAt && ` · ${DAY.format(new Date(item.decidedAt))} 处理`}
      </p>
      {item.reason && (
        <p className="mt-1 text-xs whitespace-pre-wrap [overflow-wrap:anywhere]">
          原因：{item.reason}
        </p>
      )}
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
            disabled={editing}
            onClick={() => setOpen(true)}
            className="min-h-11 text-sm font-semibold text-navy underline underline-offset-2 disabled:text-muted disabled:no-underline"
          >
            {editing ? '请先完成当前申诉' : '申诉'}
          </button>
        )}
      </div>
      {canAppeal && open && <AppealForm caseId={item.id} onClose={() => setOpen(false)} />}
    </li>
  );
}

function AppealForm({ caseId, onClose }: { caseId: string; onClose: () => void }) {
  const trackAppeal = useContext(TrackAppeal);
  useEffect(() => trackAppeal?.(), [trackAppeal]);
  const queryClient = useQueryClient();
  const { me } = useMe();
  const features = useFeatures();
  const attachments =
    features.isSuccess && features.data.some((f) => f.key === 'matching' && f.available);
  const key = useRef(idempotencyKey());
  const [text, setText] = useState('');
  const [files, setFiles] = useState<Uploaded[]>([]);
  const [uploading, setUploading] = useState(false);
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
    onSuccess: (appeal) => {
      const accepted = (item: Case) => ({ ...item, canAppeal: false, appealStatus: appeal.status });
      queryClient.setQueriesData<CasePage>(
        { queryKey: ['my-cases', me?.id, 'pages'] },
        (current) =>
          current && {
            ...current,
            items: current.items.map((item) => (item.id === caseId ? accepted(item) : item)),
          },
      );
      queryClient.setQueryData<Case>(
        ['my-cases', me?.id, 'detail', caseId],
        (current) => current && accepted(current),
      );
      onClose();
      void queryClient.invalidateQueries({ queryKey: ['my-cases', me?.id] });
    },
    onError: (error) => {
      if (
        error instanceof ApiError &&
        ['INVALID_STATE_TRANSITION', 'NOT_FOUND', 'VERSION_CONFLICT'].includes(error.code)
      )
        void queryClient.invalidateQueries({ queryKey: ['my-cases', me?.id] });
    },
  });
  return (
    <div className="mt-2 rounded-[4px] bg-surface px-3 py-3">
      <textarea
        value={text}
        disabled={send.isPending}
        onChange={(event) => setText(event.target.value)}
        rows={3}
        maxLength={2000}
        aria-label="申诉理由"
        placeholder="说明为什么这样处理不合适，例如这句话前后在说什么、哪个词被误判了。每条只能申诉一次。"
        className="block w-full rounded-[3px] bg-card px-3 py-2 text-base"
      />
      <fieldset disabled={send.isPending} className="mt-2 min-w-0">
        {attachments || files.length > 0 || uploading ? (
          <EvidencePicker
            files={files}
            onChange={setFiles}
            onBusy={setUploading}
            purpose="OPPORTUNITY_ATTACHMENT"
            max={attachments ? 5 : files.length}
          />
        ) : (
          <p className="text-xs text-muted">
            {features.isPending
              ? '正在检查附件上传状态，可直接提交文字申诉。'
              : '附件上传暂不可用，可直接提交文字申诉。'}
          </p>
        )}
      </fieldset>
      {send.isError && <p className="mt-2 text-sm text-zhu">{errorText(send.error)}</p>}
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          disabled={!text.trim() || send.isPending || uploading}
          onClick={() => send.mutate()}
          className="btn btn-flag btn-sm disabled:opacity-50"
        >
          {uploading ? '附件上传中' : send.isPending ? '正在提交' : '提交申诉'}
        </button>
        <button
          type="button"
          disabled={uploading || send.isPending}
          onClick={onClose}
          className="btn btn-ghost btn-sm"
        >
          取消
        </button>
      </div>
    </div>
  );
}
