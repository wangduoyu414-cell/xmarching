'use client';

import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { clsx } from 'clsx';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { Empty, ErrorState, LoginCard, Skeleton } from '@/components/States';
import { EvidencePicker, type Uploaded } from '@/components/records/Evidence';
import { api, call, errorText, idempotencyKey, type Me } from '@/lib/client';
import {
  type Application,
  APPLICATION_STATUS,
  DAY,
  isEquipment,
  type Opportunity,
  OPPORTUNITY_TYPE,
  useOpportunity,
} from '@/lib/opportunities';
import { VISIBILITIES, VISIBILITY, type Visibility } from '@/lib/records';
import { regionName } from '@/lib/region';
import { siteHref, useMe } from '@/lib/session';
import { Browse } from './Browse';
import { Postings } from './Postings';
import { useConfirm } from '@xmarching/community-ui';

export type Tab = 'browse' | 'applied' | 'posted';

/**
 * 机会（09 §3.10、10 号计划 WP3.2）：默认“找机会”（表演者底栏第一格就是这里），投递只给发布方看。
 * 从官网“投递”、社区内容流进来带 `?apply=机会 id`。发过机会的乐团管理员、机构成员在“我发布的”里看投递。
 */
export function OpportunitiesView({ applyId, tab }: { applyId?: string; tab: Tab }) {
  const { me, loading } = useMe();
  const router = useRouter();
  const posted = useQuery({
    queryKey: ['my-opportunities'],
    queryFn: () =>
      call(() => api.GET('/api/v1/me/opportunities', { params: { query: { pageSize: 50 } } })),
    enabled: Boolean(me),
    retry: false,
  });
  // 能发布机会的人（乐团管理员、机构成员）才有“我发布的”
  const canPost = posted.isSuccess;

  return (
    <main className="pb-10">
      <AppBar title="机会" />
      {loading ? (
        <Skeleton />
      ) : !me ? (
        <LoginCard body="登录后投递演出、招募、教练岗位等机会，看投递进度。" />
      ) : (
        <>
          {applyId && <ApplyPanel id={applyId} me={me} />}
          <div role="tablist" className="flex gap-2 px-4 pt-4">
            {(
              [
                ['browse', '找机会'],
                ['applied', '我的投递'],
                ...(canPost ? [['posted', '我发布的'] as const] : []),
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                onClick={() =>
                  router.replace(key === 'browse' ? '/opportunities' : `/opportunities?tab=${key}`)
                }
                className={clsx(
                  'h-9 rounded-[3px] px-4 text-sm font-semibold',
                  tab === key
                    ? 'bg-navy text-white'
                    : 'bg-card text-muted shadow-[0_0_0_1px_var(--color-line)]',
                )}
              >
                {label}
              </button>
            ))}
          </div>
          {tab === 'posted' && canPost ? (
            <Postings items={posted.data.items} />
          ) : tab === 'applied' ? (
            <MyApplications me={me} />
          ) : (
            <Browse me={me} />
          )}
        </>
      )}
    </main>
  );
}

/** 投递：附言和附件；未成年人先请家长同意；履历快照自动附上（二手和租赁不附） */
function ApplyPanel({ id, me }: { id: string; me: Me }) {
  const queryClient = useQueryClient();
  const opportunity = useOpportunity(id);
  const key = useRef(idempotencyKey());
  const [message, setMessage] = useState('');
  const [files, setFiles] = useState<Uploaded[]>([]);
  const minor = me.isMinor;
  const bindings = useQuery({
    queryKey: ['guardian-bindings'],
    queryFn: () => call(() => api.GET('/api/v1/me/guardian-bindings')),
    enabled: minor,
  });
  const requests = useQuery({
    queryKey: ['guardian-requests'],
    queryFn: () => call(() => api.GET('/api/v1/me/guardian-requests')),
    enabled: minor,
  });
  const o = opportunity.data;
  const same = (r: NonNullable<typeof requests.data>[number]) =>
    r.kind === 'OPPORTUNITY' && r.targetId === id && r.targetVersion === o?.version;
  const consent = (requests.data ?? []).find((r) => same(r) && r.status === 'APPROVED');
  const waiting = (requests.data ?? []).find((r) => same(r) && r.status === 'PENDING');
  const guardian = (Array.isArray(bindings.data) ? bindings.data : []).find(
    (b) => b.status === 'APPROVED',
  );
  const ask = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/me/guardian-requests', {
          params: { header: { 'Idempotency-Key': idempotencyKey() } },
          body: {
            kind: 'OPPORTUNITY',
            targetId: id,
            targetVersion: o!.version,
            guardianUserId: guardian!.guardianUserId,
          },
        }),
      ),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['guardian-requests'] }),
  });
  const apply = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/opportunities/{id}/applications', {
          params: { path: { id }, header: { 'Idempotency-Key': key.current } },
          body: {
            message: message.trim(),
            attachments: files.map((f) => f.id),
            ...(consent ? { guardianConsentId: consent.id } : {}),
          },
        }),
      ),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['my-applications'] }),
  });

  if (opportunity.isPending) return <Skeleton rows={2} />;
  if (opportunity.isError)
    return <ErrorState error={opportunity.error} retry={() => void opportunity.refetch()} />;
  if (!o) return null;
  const closed = o.status !== 'OPEN' || new Date(o.deadline) <= new Date();
  const blockedForMinor = minor && !o.acceptsMinors;

  return (
    <section className="mx-4 mt-4 card px-4 py-4">
      <p className="text-xs font-semibold text-muted">
        {OPPORTUNITY_TYPE[o.type]}
        {o.poster?.name && ` · ${o.poster.name}`}
        {regionName(o.regionCode) && ` · ${regionName(o.regionCode)}`}
      </p>
      <h2 className="title mt-1 text-[1.125rem] leading-snug">{o.title}</h2>
      <p className="mt-1 text-xs text-faint">
        {DAY.format(new Date(o.startsAt))}
        {o.endsAt.slice(0, 10) !== o.startsAt.slice(0, 10) && `–${DAY.format(new Date(o.endsAt))}`}
        {o.compensation && ` · ${o.compensation}`} · {DAY.format(new Date(o.deadline))} 截止
      </p>
      {o.description && (
        <p className="mt-2 whitespace-pre-line text-sm leading-relaxed">{o.description}</p>
      )}
      {o.requirements && (
        <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-muted">
          {o.requirements}
        </p>
      )}
      {apply.data ? (
        <p className="mt-3 rounded-[3px] bg-lv-soft px-3 py-2 text-sm text-lv-deep">
          已投递。发布方查看、入围或录用时会通知你，进度在“我的投递”里。
        </p>
      ) : closed ? (
        <p className="mt-3 text-sm text-muted">这个机会已经截止。</p>
      ) : blockedForMinor ? (
        <p className="mt-3 text-sm text-muted">这个机会不招未成年人。</p>
      ) : (
        <div className="mt-3 space-y-3">
          <textarea
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            rows={4}
            maxLength={2000}
            aria-label="附言"
            placeholder="介绍一下自己：声部、学了多久、参加过哪些演出，什么时候方便。"
            className="block w-full rounded-[3px] bg-surface px-3 py-2 text-base"
          />
          <EvidencePicker
            files={files}
            onChange={setFiles}
            purpose="OPPORTUNITY_ATTACHMENT"
            label="添加附件（演出照片、证书，图片或 PDF）"
            max={10}
          />
          {!isEquipment(o.type) && (
            <p className="text-xs text-muted">
              投递时会附上你履历里的条目，只给发布方看；被录用后，你再决定要不要写进履历。
            </p>
          )}
          {minor && !consent && (
            <div className="rounded-[3px] bg-teng-soft px-3 py-2.5 text-sm">
              {waiting ? (
                <p>已经请家长同意，家长同意后就能投递。</p>
              ) : guardian ? (
                <>
                  <p>未成年人投递要家长同意。</p>
                  <button
                    type="button"
                    disabled={ask.isPending}
                    onClick={() => ask.mutate()}
                    className="btn btn-ghost btn-sm mt-2"
                  >
                    请家长同意
                  </button>
                </>
              ) : (
                <p>未成年人投递要家长同意。先请家长在学堂里绑定你（“我的 → 让家长绑定我”）。</p>
              )}
              {ask.isError && <p className="mt-1 text-zhu">{errorText(ask.error)}</p>}
            </div>
          )}
          {apply.isError && (
            <p className="text-sm text-zhu">
              {apply.error instanceof ApiError && apply.error.code === 'INVALID_STATE_TRANSITION'
                ? '你已经投过这个机会，或者它已经截止。'
                : apply.error instanceof ApiError && apply.error.code === 'FORBIDDEN'
                  ? '你不能投递这个机会（自己乐团或机构发布的机会不能投）。'
                  : apply.error instanceof ApiError && apply.error.code === 'POLICY_DENIED'
                    ? '你的账号现在不能投递这类机会（“机会投递”设置不允许）。'
                    : errorText(apply.error)}
            </p>
          )}
          <button
            type="button"
            disabled={!message.trim() || apply.isPending || (minor && !consent)}
            onClick={() => apply.mutate()}
            className="btn btn-flag disabled:opacity-50"
          >
            {apply.isPending ? '投递中…' : '投递'}
          </button>
        </div>
      )}
    </section>
  );
}

function MyApplications({ me }: { me: Me }) {
  const list = useQuery({
    queryKey: ['my-applications'],
    queryFn: () =>
      call(() => api.GET('/api/v1/me/applications', { params: { query: { pageSize: 50 } } })),
  });
  const ids = [...new Set((list.data?.items ?? []).map((a) => a.opportunityId))];
  const opportunities = useQueries({
    queries: ids.map((id) => ({
      queryKey: ['opportunity', id],
      queryFn: () =>
        call(() => api.GET('/api/v1/opportunities/{id}', { params: { path: { id } } })),
      retry: false,
      staleTime: 60_000,
    })),
  });
  const of = (id: string) => opportunities[ids.indexOf(id)]?.data;
  if (list.isPending) return <Skeleton rows={2} />;
  if (list.isError) return <ErrorState error={list.error} retry={() => void list.refetch()} />;
  return (
    <section className="px-4 pt-4">
      <h2 className="title text-[1.0625rem]">我的投递</h2>
      {list.data.items.length ? (
        <ul className="mt-2 space-y-2">
          {list.data.items.map((a) => (
            <ApplicationRow key={a.id} a={a} o={of(a.opportunityId)} me={me} />
          ))}
        </ul>
      ) : (
        <Empty
          title="还没有投递"
          body="在官网“社区 → 机会”里看演出、招募、教练岗位，点“投递”会回到这里。"
          action={
            <a href={siteHref('/community/opportunities')} className="btn btn-ghost btn-sm">
              去看机会
            </a>
          }
        />
      )}
    </section>
  );
}

function ApplicationRow({ a, o, me }: { a: Application; o?: Opportunity; me: Me }) {
  const askConfirm = useConfirm();
  const queryClient = useQueryClient();
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['my-applications'] });
  const withdraw = useMutation({
    mutationFn: () =>
      call(() =>
        api.PATCH('/api/v1/applications/{id}', {
          params: { path: { id: a.id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { action: 'WITHDRAW', version: a.version },
        }),
      ),
    onSuccess: refresh,
  });
  const [visibility, setVisibility] = useState<Visibility>(me.isMinor ? 'TEAM' : 'PUBLIC');
  const confirm = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/applications/{id}/resume', {
          params: { path: { id: a.id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { version: a.version, visibility },
        }),
      ),
    onSuccess: refresh,
  });
  const live = ['SUBMITTED', 'VIEWED', 'SHORTLISTED'].includes(a.status);
  const canConfirm = a.status === 'ACCEPTED' && !a.resumeConfirmedAt && o && !isEquipment(o.type);
  return (
    <li className="card-flat px-4 py-3 text-sm">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0">
          <span className="block font-semibold leading-snug">{o?.title ?? '机会已下架'}</span>
          {o && (
            <span className="text-xs text-muted">
              {OPPORTUNITY_TYPE[o.type]}
              {o.poster?.name && ` · ${o.poster.name}`}
            </span>
          )}
        </p>
        <span
          className={clsx(
            'shrink-0 font-semibold',
            a.status === 'ACCEPTED'
              ? 'text-lv-deep'
              : a.status === 'SHORTLISTED'
                ? 'text-teng-deep'
                : 'text-muted',
          )}
        >
          {APPLICATION_STATUS[a.status]}
        </span>
      </div>
      <p className="mt-0.5 text-xs text-faint">
        {DAY.format(new Date(a.createdAt))} 投递
        {a.reason && a.status === 'DECLINED' && ` · ${a.reason}`}
        {a.resumeConfirmedAt && ` · 已写进履历（${VISIBILITY[a.resumeVisibility]}）`}
      </p>
      {live && (
        <button
          type="button"
          disabled={withdraw.isPending}
          onClick={async () => {
            if (
              await askConfirm({
                title: '撤回这次投递？',
                body: '撤回后不能再投同一个机会。',
                confirmText: '撤回投递',
                tone: 'danger',
              })
            )
              withdraw.mutate();
          }}
          className="mt-1 h-8 text-xs text-muted underline underline-offset-2"
        >
          撤回
        </button>
      )}
      {canConfirm && (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-[3px] bg-surface px-3 py-2">
          <span className="text-xs">写进履历，谁能看：</span>
          <select
            value={visibility}
            onChange={(event) => setVisibility(event.target.value as Visibility)}
            aria-label="写进履历后谁能看"
            className="h-8 rounded-[3px] bg-card px-2 text-sm"
          >
            {VISIBILITIES.filter((v) => !me.isMinor || v !== 'PUBLIC').map((v) => (
              <option key={v} value={v}>
                {VISIBILITY[v]}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={confirm.isPending}
            onClick={() => confirm.mutate()}
            className="btn btn-ghost btn-sm"
          >
            写进履历
          </button>
        </div>
      )}
      {(withdraw.isError || confirm.isError) && (
        <p className="mt-1 text-xs text-zhu">{errorText(withdraw.error ?? confirm.error)}</p>
      )}
    </li>
  );
}
