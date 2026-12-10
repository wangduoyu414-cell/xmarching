'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import { type Claim, CLAIM_EVIDENCE, CLAIM_STATUS, CLAIM_SUBJECT, DAY } from '@/lib/records';
import { useMe } from '@/lib/session';
import { EvidencePicker, type Uploaded } from './Evidence';
import { useConfirm } from '@xmarching/community-ui';

export type ClaimTarget = { type: 'TEAM' | 'PERSON' | 'ORG'; id: string; name?: string };

/** 认领之后各自得到什么（09 §5.1） */
const AFTER: Record<ClaimTarget['type'], string> = {
  TEAM: '通过后你成为乐团管理员，可以补充成员、装备和节目。建议再指定一位管理员，避免老师离开后乐团失联。',
  PERSON: '通过后人物页和你的账号关联，履历开始自动汇集。',
  ORG: '通过后机构显示“已认领”，可以纠正事实、确认署名；入驻后开放全部机构功能。',
};

/**
 * 认领（09 §5.1、10 号计划 WP1.4）：从官网的乐团、人物、机构页点“这是我的……”进来。
 * 满足自动通过条件的立即生效，其余进运营台复核；下面列出我的认领进度。
 */
export function ClaimView({ target }: { target: ClaimTarget | null }) {
  const { me, loading } = useMe();
  return (
    <main className="pb-10">
      <AppBar title="认领" back="/me" />
      {loading ? (
        <Skeleton />
      ) : !me ? (
        <LoginCard body="登录后认领你的乐团、人物页或机构。学堂和官网用同一个账号。" />
      ) : (
        <>
          {target ? (
            <ClaimForm target={target} />
          ) : (
            <p className="px-4 pt-4 text-sm leading-relaxed text-muted">
              在官网的乐团页、人物页、机构页点“这是我的……”，就能从这里提交认领。
            </p>
          )}
          <MyClaims />
        </>
      )}
    </main>
  );
}

function ClaimForm({ target }: { target: ClaimTarget }) {
  const queryClient = useQueryClient();
  const key = useRef(idempotencyKey());
  const [files, setFiles] = useState<Uploaded[]>([]);
  const [text, setText] = useState('');
  const submit = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/claims', {
          params: { header: { 'Idempotency-Key': key.current } },
          body: {
            subjectType: target.type,
            subjectId: target.id,
            evidenceFileIds: files.map((f) => f.id),
            ...(text.trim() ? { evidenceText: text.trim() } : {}),
          },
        }),
      ),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['my-claims'] }),
  });
  const label = CLAIM_SUBJECT[target.type];

  if (submit.data)
    return (
      <section className="mx-4 mt-4 card px-4 py-4">
        <h2 className="title text-[1.0625rem]">
          {submit.data.status === 'APPROVED' ? '认领成功' : '已提交，等运营复核'}
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-muted">
          {submit.data.status === 'APPROVED'
            ? AFTER[target.type]
            : '运营复核后会通知你结果；有人提出异议时，运营会联系双方。'}
        </p>
        {submit.data.status === 'APPROVED' && target.type === 'TEAM' && (
          <Link href="/manage" className="btn btn-flag btn-sm mt-3">
            去管理乐团
          </Link>
        )}
      </section>
    );

  return (
    <section className="mx-4 mt-4 card px-4 py-4">
      <h2 className="title text-[1.0625rem]">
        认领{label}
        {target.name && `：${target.name}`}
      </h2>
      <p className="mt-1 text-sm leading-relaxed text-muted">{CLAIM_EVIDENCE[target.type]}</p>
      <p className="mt-1 text-xs leading-relaxed text-faint">{AFTER[target.type]}</p>
      <label className="mt-3 block text-sm font-semibold">
        说明
        <textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          rows={3}
          maxLength={2000}
          placeholder={
            target.type === 'TEAM'
              ? '例如：我是这支乐团的指导老师，2025 年起带队，报名时用的就是这个账号。'
              : target.type === 'PERSON'
                ? '例如：这是我本人，2024 年在这支乐团吹小号。'
                : '例如：我在这家机构负责市场，附营业执照和在职证明。'
          }
          className="mt-1 block w-full rounded-[3px] bg-surface px-3 py-2 text-base font-normal"
        />
      </label>
      <div className="mt-3">
        <EvidencePicker files={files} onChange={setFiles} />
      </div>
      {submit.isError && <p className="mt-2 text-sm text-zhu">{errorText(submit.error)}</p>}
      <button
        type="button"
        disabled={submit.isPending || (!files.length && !text.trim())}
        onClick={() => submit.mutate()}
        className="btn btn-flag mt-4 disabled:opacity-50"
      >
        {submit.isPending ? '提交中…' : '提交认领'}
      </button>
    </section>
  );
}

function MyClaims() {
  const list = useQuery({
    queryKey: ['my-claims'],
    queryFn: () =>
      call(() => api.GET('/api/v1/me/claims', { params: { query: { pageSize: 50 } } })),
  });
  if (list.isPending) return <Skeleton rows={2} />;
  if (list.isError) return <ErrorState error={list.error} retry={() => void list.refetch()} />;
  if (!list.data.items.length) return null;
  return (
    <section className="mt-6 px-4">
      <h2 className="title text-[1.0625rem]">我的认领</h2>
      <ul className="card-flat mt-2 divide-y divide-line">
        {list.data.items.map((c) => (
          <ClaimRow key={c.id} claim={c} />
        ))}
      </ul>
    </section>
  );
}

function ClaimRow({ claim }: { claim: Claim }) {
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const withdraw = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/claims/{id}/withdraw', {
          params: { path: { id: claim.id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { reason: '本人撤回', version: claim.version },
        }),
      ),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['my-claims'] }),
  });
  return (
    <li className="px-4 py-3 text-sm">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0">
          <span className="text-xs text-muted">{CLAIM_SUBJECT[claim.subjectType]}</span>
          <span className="ml-1.5 font-semibold">{claim.subjectLabel ?? '名称待补充'}</span>
        </p>
        <span
          className={
            claim.status === 'APPROVED'
              ? 'shrink-0 font-semibold text-lv-deep'
              : claim.status === 'PENDING' || claim.status === 'DISPUTED'
                ? 'shrink-0 font-semibold text-teng-deep'
                : 'shrink-0 text-muted'
          }
        >
          {CLAIM_STATUS[claim.status]}
        </span>
      </div>
      <p className="mt-0.5 text-xs text-faint">
        {DAY.format(new Date(claim.createdAt))} 提交
        {claim.reason && claim.status === 'REJECTED' && ` · 原因：${claim.reason}`}
      </p>
      {claim.status === 'PENDING' && (
        <button
          type="button"
          disabled={withdraw.isPending}
          onClick={async () => {
            if (
              await confirm({
                title: '撤回这条认领？',
                body: '之后可以重新提交。',
                confirmText: '撤回',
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
      {withdraw.isError && <p className="text-xs text-zhu">{errorText(withdraw.error)}</p>}
    </li>
  );
}
