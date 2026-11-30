'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, QrCode, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Section, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import { sectionLabel } from '@/lib/learn';
import type { ManagedMember } from '@/lib/teach';
import { TeamGearPanel } from './TeamGearPanel';

const ROLE: Record<ManagedMember['role'], string> = {
  LEADER: '团长',
  TEACHER: '老师',
  COACH: '教练',
  SECTION_LEADER: '声部长',
  MEMBER: '队员',
  ALUMNI: '校友',
  STAFF: '工作人员',
};
/** 常用声部；成员原来的声部不在表里时也保留 */
const SECTIONS = ['PERCUSSION', 'BRASS', 'GUARD', 'CONDUCTOR', 'PIT'];

const DATE = new Intl.DateTimeFormat('zh-CN', {
  month: 'long',
  day: 'numeric',
  timeZone: 'Asia/Shanghai',
});

/** 乐团：入团申请、邀请码、成员与声部、本团装备墙（WP1.3 / WP2.5） */
export function TeamPanel({
  teamId,
  initialGearId,
}: {
  teamId: string;
  initialGearId?: string;
}) {
  return (
    <div className="grid gap-x-6 lg:grid-cols-2">
      <div>
        <JoinRequests teamId={teamId} />
        <Invites teamId={teamId} />
        <TeamGearPanel teamId={teamId} initialGearId={initialGearId} />
      </div>
      <Members teamId={teamId} />
    </div>
  );
}

function useMembers(teamId: string, status: 'PENDING' | 'CONFIRMED') {
  return useQuery({
    queryKey: ['team-members', 'manage', teamId, status],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/manage/teams/{id}/members', {
          params: { path: { id: teamId }, query: { status, pageSize: 100 } },
        }),
      ),
  });
}

function JoinRequests({ teamId }: { teamId: string }) {
  const queryClient = useQueryClient();
  const pending = useMembers(teamId, 'PENDING');
  const decide = useMutation({
    mutationFn: ({ id, ok }: { id: string; ok: boolean }) =>
      call(() =>
        ok
          ? api.POST('/api/v1/team-members/{id}/confirm', {
              params: { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } },
              body: { reason: '老师确认入团' },
            })
          : api.POST('/api/v1/team-members/{id}/reject', {
              params: { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } },
              body: { reason: '老师未通过入团申请' },
            }),
      ),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['team-members'] }),
  });
  const items = pending.data?.items ?? [];
  return (
    <Section title="入团申请">
      {pending.isPending ? (
        <Skeleton rows={1} />
      ) : items.length ? (
        <ul className="space-y-2">
          {items.map((m) => (
            <li key={m.id} className="card-flat flex flex-wrap items-center gap-3 px-4 py-3">
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{m.nickname ?? '新成员'}</span>
                <span className="text-sm text-muted">
                  {m.sectionCode ? `${sectionLabel(m.sectionCode)} · ` : ''}
                  {DATE.format(new Date(m.createdAt))} 申请
                </span>
              </span>
              <button
                type="button"
                disabled={decide.isPending}
                onClick={() => decide.mutate({ id: m.id, ok: false })}
                className="h-9 px-2 text-sm font-semibold text-muted"
              >
                不通过
              </button>
              <button
                type="button"
                disabled={decide.isPending}
                onClick={() => decide.mutate({ id: m.id, ok: true })}
                className="btn btn-ghost btn-sm"
              >
                确认入团
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">没有待确认的入团申请。</p>
      )}
      {decide.isError && <p className="mt-2 text-sm text-zhu">{errorText(decide.error)}</p>}
    </Section>
  );
}

function Invites({ teamId }: { teamId: string }) {
  const queryClient = useQueryClient();
  const [days, setDays] = useState(7);
  const [maxUses, setMaxUses] = useState(60);
  const [autoConfirm, setAutoConfirm] = useState(false);
  const [qr, setQr] = useState<{ code: string; image: string } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const invites = useQuery({
    queryKey: ['team-invites', teamId],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/teams/{id}/invites', {
          params: { path: { id: teamId }, query: { pageSize: 50 } },
        }),
      ),
  });
  const create = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/teams/{id}/invites', {
          params: { path: { id: teamId }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: {
            expiresAt: new Date(Date.now() + days * 86_400_000).toISOString(),
            maxUses,
            autoConfirm,
          },
        }),
      ),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['team-invites', teamId] }),
  });
  const revoke = useMutation({
    mutationFn: (code: string) =>
      call(() =>
        api.DELETE('/api/v1/invites/{idOrCode}', {
          params: { path: { idOrCode: code }, header: { 'Idempotency-Key': idempotencyKey() } },
        }),
      ),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['team-invites', teamId] }),
  });
  const link = (code: string) => new URL(`/learn/join/${code}`, window.location.origin).href;
  const showQr = async (code: string) => {
    const encoder = await import('qrcode');
    setQr({ code, image: await encoder.toDataURL(link(code), { width: 280, margin: 2 }) });
  };
  const items = [...(invites.data?.items ?? [])].sort(
    (a, b) => Number(b.status === 'ACTIVE') - Number(a.status === 'ACTIVE'),
  );

  return (
    <Section title="邀请码">
      <div className="card px-4 py-4">
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm font-semibold">
            有效期
            <select
              value={days}
              onChange={(event) => setDays(Number(event.target.value))}
              className="mt-1 block h-11 w-full rounded-[3px] bg-surface px-3 text-base font-normal"
            >
              {[1, 7, 30, 90].map((d) => (
                <option key={d} value={d}>
                  {d} 天
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-semibold">
            人数上限
            <input
              inputMode="numeric"
              value={maxUses}
              onChange={(event) =>
                setMaxUses(Math.min(500, Number(event.target.value.replace(/\D/g, '')) || 1))
              }
              className="mt-1 block h-11 w-full rounded-[3px] bg-surface px-3 font-num text-base font-normal"
            />
          </label>
        </div>
        <label className="mt-3 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={autoConfirm}
            onChange={(event) => setAutoConfirm(event.target.checked)}
            className="size-5 accent-[var(--color-navy)]"
          />
          扫码后直接入团，不用老师再确认
        </label>
        {create.isError && <p className="mt-2 text-sm text-zhu">{errorText(create.error)}</p>}
        <button
          type="button"
          disabled={create.isPending}
          onClick={() => create.mutate()}
          className="btn btn-ghost mt-3"
        >
          {create.isPending ? '生成中…' : '生成邀请码'}
        </button>
      </div>
      {qr && (
        <div className="card-flat mt-3 flex flex-col items-center px-4 py-4 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element -- 本地生成的二维码 */}
          <img
            src={qr.image}
            alt={`邀请码 ${qr.code} 的二维码`}
            width={280}
            height={280}
            className="size-56"
          />
          <p className="mt-2 font-num text-2xl tracking-widest text-navy">{qr.code}</p>
          <p className="mt-1 text-sm text-muted">学生用微信扫一扫，或在学堂“乐团”里输入邀请码。</p>
          <button type="button" onClick={() => setQr(null)} className="mt-2 h-9 text-sm text-muted">
            收起
          </button>
        </div>
      )}
      {invites.isPending ? (
        <div className="mt-3">
          <Skeleton rows={1} />
        </div>
      ) : (
        items.length > 0 && (
          <ul className="mt-3 space-y-2">
            {items.map((invite) => (
              <li key={invite.id} className="card-flat flex flex-wrap items-center gap-2 px-4 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block break-all font-num text-lg tracking-widest text-navy">
                    {invite.code}
                  </span>
                  <span className="text-sm text-muted">
                    {invite.status === 'ACTIVE'
                      ? `${invite.expiresAt ? `${DATE.format(new Date(invite.expiresAt))}前有效` : '长期有效'} · 已用 ${invite.usedCount}${invite.maxUses ? `/${invite.maxUses}` : ''}${invite.autoConfirm ? ' · 直接入团' : ''}`
                      : invite.status === 'REVOKED'
                        ? '已停用'
                        : '已过期'}
                  </span>
                </span>
                {invite.status === 'ACTIVE' && (
                  <>
                    <button
                      type="button"
                      onClick={() => void showQr(invite.code)}
                      aria-label="显示二维码"
                      className="grid size-10 place-items-center text-navy"
                    >
                      <QrCode aria-hidden="true" className="size-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(link(invite.code));
                        setCopied(invite.code);
                      }}
                      aria-label="复制入团链接"
                      className="grid size-10 place-items-center text-navy"
                    >
                      <Copy aria-hidden="true" className="size-5" />
                    </button>
                    <button
                      type="button"
                      disabled={revoke.isPending}
                      onClick={() => revoke.mutate(invite.code)}
                      aria-label="停用邀请码"
                      className="grid size-10 place-items-center text-muted"
                    >
                      <Trash2 aria-hidden="true" className="size-5" />
                    </button>
                  </>
                )}
                {copied === invite.code && (
                  <span className="w-full text-xs text-lv-deep">已复制入团链接</span>
                )}
              </li>
            ))}
          </ul>
        )
      )}
    </Section>
  );
}

function Members({ teamId }: { teamId: string }) {
  const members = useMembers(teamId, 'CONFIRMED');
  const items = [...(members.data?.items ?? [])].sort((a, b) =>
    (a.sectionCode ?? '').localeCompare(b.sectionCode ?? ''),
  );
  return (
    <Section
      title="成员"
      more={<span className="font-num text-sm text-muted">{members.data?.total ?? ''}</span>}
    >
      {members.isPending ? (
        <Skeleton rows={2} />
      ) : items.length ? (
        <ul className="space-y-2">
          {items.map((m) => (
            <MemberRow key={m.id} member={m} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">还没有成员。生成邀请码发给学生，扫码就能申请入团。</p>
      )}
    </Section>
  );
}

function MemberRow({ member }: { member: ManagedMember }) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [role, setRole] = useState(member.role);
  const [section, setSection] = useState(member.sectionCode ?? '');
  const save = useMutation({
    mutationFn: () =>
      call(() =>
        api.PATCH('/api/v1/team-members/{id}', {
          params: { path: { id: member.id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { role, version: member.version, ...(section ? { sectionCode: section } : {}) },
        }),
      ),
    onSuccess: () => {
      setEditing(false);
      void queryClient.invalidateQueries({ queryKey: ['team-members'] });
    },
  });
  const sections = [...new Set([...SECTIONS, ...(member.sectionCode ? [member.sectionCode] : [])])];
  return (
    <li className="card-flat px-4 py-3">
      <div className="flex items-center gap-3">
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{member.nickname ?? '成员'}</span>
          <span className="text-sm text-muted">
            {ROLE[member.role]}
            {member.sectionCode
              ? ` · ${member.sectionName || sectionLabel(member.sectionCode)}`
              : ''}
          </span>
        </span>
        {!editing && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="h-9 px-2 text-sm font-semibold text-navy"
          >
            改角色、声部
          </button>
        )}
      </div>
      {editing && (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <select
            value={role}
            onChange={(event) => setRole(event.target.value as ManagedMember['role'])}
            aria-label="角色"
            className="h-11 rounded-[3px] bg-surface px-2 text-base"
          >
            {(Object.keys(ROLE) as ManagedMember['role'][]).map((r) => (
              <option key={r} value={r}>
                {ROLE[r]}
              </option>
            ))}
          </select>
          <select
            value={section}
            onChange={(event) => setSection(event.target.value)}
            aria-label="声部"
            className="h-11 rounded-[3px] bg-surface px-2 text-base"
          >
            <option value="">不分声部</option>
            {sections.map((code) => (
              <option key={code} value={code}>
                {sectionLabel(code)}
              </option>
            ))}
          </select>
          {save.isError && <p className="col-span-2 text-sm text-zhu">{errorText(save.error)}</p>}
          <div className="col-span-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="h-9 px-2 text-sm font-semibold text-muted"
            >
              取消
            </button>
            <button
              type="button"
              disabled={save.isPending}
              onClick={() => save.mutate()}
              className="btn btn-ghost btn-sm"
            >
              保存
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
