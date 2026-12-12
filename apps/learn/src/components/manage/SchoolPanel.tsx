'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Section, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import { TeamPanel } from './TeamPanel';

const VIA: Record<string, string> = {
  SELECT: '自己选的学校',
  INVITE: '邀请码',
  ADMIN: '管理员添加',
};

/**
 * 学校管理员：审核学生的学校归属（WP1.3，未成年人昵称按规则遮蔽），管理本校的乐团。
 * 点一个乐团进入它的入团申请、邀请码和成员。
 */
export function SchoolPanel({ schoolId }: { schoolId: string }) {
  const [team, setTeam] = useState<SchoolTeam | null>(null);
  if (team)
    return (
      <>
        <button
          type="button"
          onClick={() => setTeam(null)}
          className="mx-4 mt-3 inline-flex h-9 items-center gap-1 text-sm font-semibold text-navy"
        >
          <ChevronLeft aria-hidden="true" className="size-4" />
          返回学校
        </button>
        <p className="break-words px-4 pt-1 text-sm font-semibold">当前乐团 · {team.name}</p>
        <TeamPanel key={team.id} teamId={team.id} />
      </>
    );
  return (
    <div className="grid gap-x-6 lg:grid-cols-2">
      <Affiliations schoolId={schoolId} />
      <SchoolTeams schoolId={schoolId} onOpen={setTeam} />
    </div>
  );
}

function Affiliations({ schoolId }: { schoolId: string }) {
  const queryClient = useQueryClient();
  const pending = useQuery({
    queryKey: ['affiliations', schoolId, 'PENDING'],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/manage/schools/{id}/affiliations', {
          params: { path: { id: schoolId }, query: { status: 'PENDING', pageSize: 100 } },
        }),
      ),
  });
  const decide = useMutation({
    mutationFn: ({ id, ok }: { id: string; ok: boolean }) =>
      call(() =>
        ok
          ? api.POST('/api/v1/manage/affiliations/{id}/approve', {
              params: { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } },
              body: { reason: '学校管理员确认' },
            })
          : api.POST('/api/v1/manage/affiliations/{id}/reject', {
              params: { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } },
              body: { reason: '学校管理员核对后未通过' },
            }),
      ),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['affiliations', schoolId] }),
  });
  const items = pending.data?.items ?? [];
  return (
    <Section title="待审核的学生">
      {pending.isPending ? (
        <Skeleton rows={1} />
      ) : items.length ? (
        <ul className="space-y-2">
          {items.map((a) => (
            <li key={a.id} className="card-flat flex flex-wrap items-center gap-3 px-4 py-3">
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{a.displayName}</span>
                <span className="text-sm text-muted">
                  {a.enrollYear} 级 · {VIA[a.via] ?? a.via}
                </span>
              </span>
              <button
                type="button"
                disabled={decide.isPending}
                onClick={() => decide.mutate({ id: a.id, ok: false })}
                className="h-9 px-2 text-sm font-semibold text-muted"
              >
                不是本校
              </button>
              <button
                type="button"
                disabled={decide.isPending}
                onClick={() => decide.mutate({ id: a.id, ok: true })}
                className="btn btn-ghost btn-sm"
              >
                确认
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">没有待审核的学生。</p>
      )}
      {decide.isError && <p className="mt-2 text-sm text-zhu">{errorText(decide.error)}</p>}
    </Section>
  );
}

type SchoolTeam = { id: string; name: string };

function SchoolTeams({
  schoolId,
  onOpen,
}: {
  schoolId: string;
  onOpen: (team: SchoolTeam) => void;
}) {
  const teams = useQuery({
    queryKey: ['school-teams', schoolId],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/manage/schools/{id}/teams', { params: { path: { id: schoolId } } }),
      ),
  });
  return (
    <Section title="本校乐团">
      {teams.isPending ? (
        <Skeleton rows={1} />
      ) : teams.data?.length ? (
        <ul className="space-y-2">
          {teams.data.map((team) => (
            <li key={team.id}>
              <button
                type="button"
                onClick={() => onOpen({ id: team.id, name: team.name })}
                className="card-flat flex w-full items-center gap-3 px-4 py-3 text-left"
              >
                <span className="min-w-0 flex-1 truncate font-semibold">{team.name}</span>
                <ChevronRight aria-hidden="true" className="size-5 text-faint" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">本校还没有登记乐团。</p>
      )}
    </Section>
  );
}
