'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { clsx } from 'clsx';
import { Paperclip } from 'lucide-react';
import { useRef, useState } from 'react';
import { ErrorState, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import {
  type Application,
  APPLICATION_STATUS,
  DAY,
  isEquipment,
  type Opportunity,
  OPPORTUNITY_STATUS,
  OPPORTUNITY_TYPE,
} from '@/lib/opportunities';
import { useRegions } from '@/lib/region';
import { useMe } from '@/lib/session';
import { beijingInputToIso, beijingNowInput, useScopes, workScopes } from '@/lib/teach';
import { useConfirm } from '@xmarching/community-ui';

/**
 * 我发布的机会：审核中、招募中、已结束；点开看投递，逐个“入围”“录用”“婉拒”。
 * 投递只给发布方看；附件和履历快照也只在这里看得到。
 */
export function Postings({ items }: { items: Opportunity[] }) {
  const [creating, setCreating] = useState(false);
  return (
    <section className="px-4 pt-4">
      <div className="flex items-center justify-between">
        <h2 className="title text-[1.0625rem]">我发布的</h2>
        {!creating && (
          <button type="button" onClick={() => setCreating(true)} className="btn btn-flag btn-sm">
            发布机会
          </button>
        )}
      </div>
      {creating && <PostForm onDone={() => setCreating(false)} />}
      {items.length ? (
        <ul className="mt-3 space-y-2">
          {items.map((o) => (
            <Posting key={o.id} o={o} />
          ))}
        </ul>
      ) : (
        !creating && <p className="mt-2 text-sm text-muted">还没有发布过机会。</p>
      )}
    </section>
  );
}

function Posting({ o }: { o: Opportunity }) {
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const close = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/opportunities/{id}/close', {
          params: { path: { id: o.id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { version: o.version, reason: '发布方提前结束' },
        }),
      ),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['my-opportunities'] }),
  });
  return (
    <li className="card-flat px-4 py-3 text-sm">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0">
          <span className="block font-semibold leading-snug">{o.title}</span>
          <span className="text-xs text-muted">
            {OPPORTUNITY_TYPE[o.type]} · {DAY.format(new Date(o.deadline))} 截止
          </span>
        </p>
        <span
          className={clsx(
            'shrink-0 font-semibold',
            o.status === 'OPEN'
              ? 'text-lv-deep'
              : o.status === 'PENDING_REVIEW'
                ? 'text-teng-deep'
                : 'text-muted',
          )}
        >
          {OPPORTUNITY_STATUS[o.status]}
        </span>
      </div>
      <div className="mt-1 flex gap-4">
        {o.status !== 'PENDING_REVIEW' && (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            className="h-8 text-xs font-semibold text-navy underline underline-offset-2"
          >
            {open ? '收起投递' : '看投递'}
          </button>
        )}
        {o.status === 'OPEN' && (
          <button
            type="button"
            disabled={close.isPending}
            onClick={async () => {
              if (
                await confirm({
                  title: '提前结束招募？',
                  body: '结束后不能再投递，已投递的仍可以处理。',
                  confirmText: '结束招募',
                  tone: 'danger',
                })
              )
                close.mutate();
            }}
            className="h-8 text-xs text-muted underline underline-offset-2"
          >
            提前结束
          </button>
        )}
      </div>
      {close.isError && <p className="text-xs text-zhu">{errorText(close.error)}</p>}
      {open && <Applicants opportunity={o} />}
    </li>
  );
}

function Applicants({ opportunity }: { opportunity: Opportunity }) {
  const list = useQuery({
    queryKey: ['opportunity-applications', opportunity.id],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/opportunities/{id}/applications', {
          params: { path: { id: opportunity.id }, query: { pageSize: 100 } },
        }),
      ),
  });
  if (list.isPending) return <Skeleton rows={1} />;
  if (list.isError) return <ErrorState error={list.error} retry={() => void list.refetch()} />;
  if (!list.data.items.length) return <p className="mt-2 text-xs text-muted">还没有人投递。</p>;
  return (
    <ul className="mt-2 space-y-2">
      {list.data.items.map((a) => (
        <Applicant key={a.id} a={a} equipment={isEquipment(opportunity.type)} />
      ))}
    </ul>
  );
}

type Decision = 'VIEW' | 'SHORTLIST' | 'ACCEPT' | 'DECLINE';

function Applicant({ a, equipment }: { a: Application; equipment: boolean }) {
  const queryClient = useQueryClient();
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const decide = useMutation({
    mutationFn: ({ action, reason }: { action: Decision; reason?: string }) =>
      call(() =>
        api.PATCH('/api/v1/applications/{id}', {
          params: { path: { id: a.id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { action, version: a.version, ...(reason ? { reason } : {}) },
        }),
      ),
    onSuccess: () => {
      setDeclining(false);
      void queryClient.invalidateQueries({
        queryKey: ['opportunity-applications', a.opportunityId],
      });
    },
  });
  const live = ['SUBMITTED', 'VIEWED', 'SHORTLISTED'].includes(a.status);
  return (
    <li className="rounded-[3px] bg-surface px-3 py-3">
      <p className="flex items-center justify-between gap-2">
        <span className="font-semibold">
          {a.applicant.displayName}
          {a.applicant.verified && (
            <span className="ml-1.5 text-xs font-semibold text-lv-deep">已认证</span>
          )}
        </span>
        <span className="text-xs font-semibold text-muted">{APPLICATION_STATUS[a.status]}</span>
      </p>
      <p className="mt-1 whitespace-pre-line leading-relaxed">{a.message}</p>
      {!equipment && a.resumeSnapshot.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-xs text-muted">
          {a.resumeSnapshot.slice(0, 8).map((item) => (
            <li key={item.id}>
              <span className="font-num">{item.year}</span> · {item.title}
            </li>
          ))}
        </ul>
      )}
      {a.attachments.length > 0 && (
        <p className="mt-2 flex flex-wrap gap-3 text-xs">
          {a.attachments.map((fileId, i) => (
            <a
              key={fileId}
              href={`/api/v1/applications/${a.id}/files/${fileId}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-navy underline underline-offset-2"
            >
              <Paperclip aria-hidden="true" className="size-3.5" />
              附件 {i + 1}
            </a>
          ))}
        </p>
      )}
      <p className="mt-1 text-xs text-faint">{DAY.format(new Date(a.createdAt))} 投递</p>
      {live && (
        <div className="mt-2 flex flex-wrap gap-2">
          {a.status === 'SUBMITTED' && (
            <button
              type="button"
              disabled={decide.isPending}
              onClick={() => decide.mutate({ action: 'VIEW' })}
              className="btn btn-ghost btn-sm"
            >
              标为已看
            </button>
          )}
          {a.status !== 'SHORTLISTED' && (
            <button
              type="button"
              disabled={decide.isPending}
              onClick={() => decide.mutate({ action: 'SHORTLIST' })}
              className="btn btn-ghost btn-sm"
            >
              入围
            </button>
          )}
          <button
            type="button"
            disabled={decide.isPending}
            onClick={() => decide.mutate({ action: 'ACCEPT' })}
            className="btn btn-flag btn-sm"
          >
            录用
          </button>
          <button
            type="button"
            disabled={decide.isPending}
            onClick={() => setDeclining((v) => !v)}
            className="h-9 px-2 text-sm text-muted"
          >
            婉拒
          </button>
        </div>
      )}
      {declining && (
        <div className="mt-2 flex gap-2">
          <input
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={200}
            aria-label="婉拒说明"
            placeholder="一句话说明（对方看得到，可不填）"
            className="h-9 min-w-0 flex-1 rounded-[3px] bg-card px-3 text-sm"
          />
          <button
            type="button"
            disabled={decide.isPending}
            onClick={() => decide.mutate({ action: 'DECLINE', reason: reason.trim() || undefined })}
            className="btn btn-ghost btn-sm"
          >
            确定
          </button>
        </div>
      )}
      {decide.isError && <p className="mt-1 text-xs text-zhu">{errorText(decide.error)}</p>}
    </li>
  );
}

const TYPES = Object.keys(OPPORTUNITY_TYPE) as Opportunity['type'][];

/** 发布机会：乐团管理员以乐团名义发（机构在机构中心发）；发出后先审核，通过才在官网出现 */
function PostForm({ onDone }: { onDone: () => void }) {
  const { me } = useMe();
  const queryClient = useQueryClient();
  const scopes = useScopes(me);
  const teams = workScopes(scopes.data ?? []).filter(
    (s) => s.type === 'TEAM' && s.role === 'TEAM_ADMIN',
  );
  const key = useRef(idempotencyKey());
  const [form, setForm] = useState({
    teamId: '',
    type: 'BAND_RECRUIT' as Opportunity['type'],
    title: '',
    description: '',
    requirements: '',
    regionCode: 'CN-BJ',
    startsAt: '',
    endsAt: '',
    deadline: '',
    compensation: '',
    acceptsMinors: false,
  });
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) =>
    setForm((f) => ({ ...f, [k]: v }));
  const teamId = form.teamId || teams[0]?.id || '';
  const regions = useRegions();
  const post = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/opportunities', {
          params: { header: { 'Idempotency-Key': key.current } },
          body: {
            posterType: 'TEAM',
            posterId: teamId,
            type: form.type,
            title: form.title.trim(),
            description: form.description.trim(),
            requirements: form.requirements.trim(),
            regionCode: form.regionCode,
            startsAt: beijingInputToIso(form.startsAt),
            endsAt: beijingInputToIso(form.endsAt),
            deadline: beijingInputToIso(form.deadline),
            ...(form.compensation.trim() ? { compensation: form.compensation.trim() } : {}),
            // 只有乐团招募和选拔营能招未成年人，而且一律要家长同意
            acceptsMinors: educational && form.acceptsMinors,
            needsGuardianConsent: educational && form.acceptsMinors,
          },
        }),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['my-opportunities'] });
      onDone();
    },
  });
  const educational = form.type === 'BAND_RECRUIT' || form.type === 'AUDITION_CAMP';
  const now = beijingNowInput();
  const valid =
    teamId &&
    form.title.trim().length >= 4 &&
    form.description.trim() &&
    form.requirements.trim() &&
    form.deadline > now &&
    form.startsAt &&
    form.endsAt &&
    form.deadline &&
    form.deadline <= form.startsAt &&
    form.startsAt <= form.endsAt;

  if (scopes.isPending) return <Skeleton rows={2} />;
  if (!teams.length)
    return (
      <p className="mt-3 rounded-[3px] bg-surface px-3 py-3 text-sm text-muted">
        以乐团名义发布机会需要乐团管理员身份；机构请在机构中心发布。
      </p>
    );
  const field = 'mt-1 block w-full rounded-[3px] bg-surface px-3 text-base font-normal';
  return (
    <form
      className="card mt-3 space-y-3 px-4 py-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (valid) post.mutate();
      }}
    >
      {teams.length > 1 && (
        <label className="block text-sm font-semibold">
          以哪个乐团发布
          <select
            value={teamId}
            onChange={(e) => set('teamId', e.target.value)}
            className={`${field} h-11`}
          >
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="block text-sm font-semibold">
        类型
        <select
          value={form.type}
          onChange={(e) => set('type', e.target.value as Opportunity['type'])}
          className={`${field} h-11`}
        >
          {TYPES.map((t) => (
            <option key={t} value={t}>
              {OPPORTUNITY_TYPE[t]}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm font-semibold">
        标题
        <input
          value={form.title}
          onChange={(e) => set('title', e.target.value)}
          maxLength={80}
          placeholder="例如：国庆文旅巡游招募小号 4 名"
          className={`${field} h-11`}
        />
      </label>
      <label className="block text-sm font-semibold">
        介绍
        <textarea
          value={form.description}
          onChange={(e) => set('description', e.target.value)}
          rows={4}
          maxLength={4000}
          placeholder="做什么、在哪里、排练和演出安排。"
          className={`${field} py-2`}
        />
      </label>
      <label className="block text-sm font-semibold">
        要求（必填）
        <textarea
          value={form.requirements}
          onChange={(e) => set('requirements', e.target.value)}
          rows={2}
          maxLength={2000}
          placeholder="声部、水平、年龄，自备乐器等。"
          className={`${field} py-2`}
        />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm font-semibold">
          地区
          <select
            value={form.regionCode}
            onChange={(e) => set('regionCode', e.target.value)}
            className={`${field} h-11`}
          >
            {(regions.data ?? [{ code: 'CN-BJ', name: '北京' }]).map((r) => (
              <option key={r.code} value={r.code}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-semibold">
          报酬（可不填）
          <input
            value={form.compensation}
            onChange={(e) => set('compensation', e.target.value)}
            maxLength={80}
            placeholder="例如：每场 300 元"
            className={`${field} h-11`}
          />
        </label>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {(
          [
            ['deadline', '投递截止'],
            ['startsAt', '开始'],
            ['endsAt', '结束'],
          ] as const
        ).map(([k, label]) => (
          <label key={k} className="block text-sm font-semibold">
            {label}
            <input
              type="datetime-local"
              value={form[k]}
              onChange={(e) => set(k, e.target.value)}
              className={`${field} h-11`}
            />
          </label>
        ))}
      </div>
      {educational && (
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={form.acceptsMinors}
            onChange={(e) => set('acceptsMinors', e.target.checked)}
            className="mt-1 size-4"
          />
          <span>接受未成年人投递（未成年人投递都要家长同意）</span>
        </label>
      )}
      {form.deadline && form.startsAt && form.deadline > form.startsAt && (
        <p className="text-sm text-zhu">投递截止要早于开始时间。</p>
      )}
      {form.deadline && form.deadline <= now && (
        <p className="text-sm text-zhu">投递截止要晚于现在。</p>
      )}
      {post.isError && (
        <p className="text-sm text-zhu">
          {post.error instanceof ApiError &&
          (post.error.details as { reason?: string } | undefined)?.reason === 'TEAM_NOT_PUBLISHED'
            ? '这个乐团还没在官网公开，暂时不能以乐团名义发布机会。'
            : post.error instanceof ApiError && post.error.code === 'VALIDATION_FAILED'
              ? '有内容不符合要求：检查时间（截止早于开始、晚于现在），或者所选地区还没开通。'
              : errorText(post.error)}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={!valid || post.isPending}
          className="btn btn-flag disabled:opacity-50"
        >
          {post.isPending ? '提交中…' : '提交审核'}
        </button>
        <button type="button" onClick={onDone} className="btn btn-ghost">
          取消
        </button>
      </div>
      <p className="text-xs text-muted">
        提交后先审核，通过后在官网“社区 → 机会”里出现。时间按北京时间填写。
      </p>
    </form>
  );
}
