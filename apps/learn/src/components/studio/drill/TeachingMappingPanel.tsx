'use client';
import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api, call, errorText } from '@/lib/client';
import { canAssign, workScopes } from '@/lib/teach';
import { teachingMapping } from './teaching-mapping';
import { parseTimelineV1 } from '@xmarching/timeline';
import type { RawTimeline } from './drill-model';

export function TeachingMappingPanel({ raw, userId }: { raw: RawTimeline; userId: string }) {
  const [teamId, setTeamId] = useState('');
  const scopes = useQuery({
    queryKey: ['my-scopes', userId],
    queryFn: () => call(() => api.GET('/api/v1/me/scopes')),
  });
  const teams = workScopes((scopes.data ?? []).filter((s) => s.status === 'ACTIVE')).filter(
    (s) => s.type === 'TEAM' && canAssign(s),
  );
  return (
    <section className="card-flat p-3 text-sm">
      <h2 className="font-semibold">教学版本与席位核对</h2>
      <p className="mt-1 text-muted">
        先用工作稿版本对照核清差异，再匹配本团成员。核对结果用于负责人手工安排排练。
      </p>
      <select
        aria-label="教学目标团队"
        className="my-2 h-11 w-full bg-surface"
        value={teamId}
        onChange={(event) => setTeamId(event.target.value)}
      >
        <option value="">明确选择目标团队</option>
        {teams.map((team) => (
          <option key={team.id} value={team.id}>
            {team.name} · {team.id.slice(-4)}
          </option>
        ))}
      </select>
      {scopes.isError && <p role="alert">{errorText(scopes.error)}</p>}
      {scopes.isSuccess && teams.some((team) => team.id === teamId) && (
        <Mapping key={teamId} raw={raw} userId={userId} teamId={teamId} />
      )}
    </section>
  );
}

function Mapping({ raw, userId, teamId }: { raw: RawTimeline; userId: string; teamId: string }) {
  const [versionLabel, setVersionLabel] = useState('');
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [seats, setSeats] = useState<Record<string, string>>({});
  const roster = useQuery({
    queryKey: ['rehearsal-mapping-roster', userId, teamId],
    retry: false,
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/manage/teams/{id}/rehearsals', { params: { path: { id: teamId } } }),
      ),
  });
  const fingerprint = JSON.stringify({
    raw,
    seats,
    versionLabel,
    rightsConfirmed,
    members: roster.data?.members.map((member) => member.memberId),
  });
  const verify = useMutation({
    mutationFn: async () => {
      const current = await call(() => api.GET('/api/v1/me'));
      if (current.id !== userId) throw new Error('账号已变化，请重新打开工作稿。');
      const freshRoles = await call(() => api.GET('/api/v1/me/scopes'));
      const freshRoster = await roster.refetch();
      if (freshRoster.isError || !freshRoster.data)
        throw freshRoster.error ?? new Error('名单读取失败');
      const result = teachingMapping({
        raw,
        teamId,
        seats,
        versionLabel,
        rightsConfirmed,
        members: freshRoster.data.members,
        allowedTeams: workScopes(freshRoles.filter((s) => s.status === 'ACTIVE'))
          .filter((s) => s.type === 'TEAM' && canAssign(s))
          .map((s) => s.id),
      });
      return { result, fingerprint };
    },
  });
  const performers = parseTimelineV1(raw).performers;
  return (
    <fieldset disabled={verify.isPending} className="space-y-2">
      <label className="block">
        教学版本名称
        <input
          maxLength={64}
          className="mt-1 h-11 w-full bg-surface px-2"
          value={versionLabel}
          onChange={(e) => setVersionLabel(e.target.value)}
        />
      </label>
      <label className="flex gap-2">
        <input
          type="checkbox"
          checked={rightsConfirmed}
          onChange={(e) => setRightsConfirmed(e.target.checked)}
        />
        我确认此为本人有权用于本团教学的自有工作稿，已核对用途与版本。
      </label>
      {roster.isError ? (
        <p role="alert">{errorText(roster.error)}</p>
      ) : roster.isPending ? (
        <p>正在核对在团名单…</p>
      ) : (
        performers.map((performer) => (
          <label key={performer.id} className="block">
            席位 {performer.id}
            <select
              className="mt-1 h-11 w-full bg-surface"
              value={seats[performer.id] ?? ''}
              onChange={(e) =>
                setSeats((previous) => ({ ...previous, [performer.id]: e.target.value }))
              }
            >
              <option value="">选择在团成员</option>
              {roster.data.members.map((member) => (
                <option key={member.memberId} value={member.memberId}>
                  {member.name} · {member.memberId.slice(-6)}
                </option>
              ))}
            </select>
          </label>
        ))
      )}
      <button
        className="btn btn-ghost btn-sm"
        disabled={!rightsConfirmed || !versionLabel.trim() || !roster.isSuccess || verify.isPending}
        onClick={() => verify.mutate()}
      >
        {verify.isPending ? '正在核对…' : '重新核权并核对席位'}
      </button>
      {verify.isError && (
        <p role="alert" className="text-zhu">
          {verify.error instanceof Error ? verify.error.message : '核对失败'}
        </p>
      )}
      {verify.data?.fingerprint === fingerprint && (
        <p role="status" className="text-lv-deep">
          已核对 {verify.data.result.versionLabel} · {verify.data.result.seats.length} 个席位。
          工作稿、名单或权限变化后需重新核对。
        </p>
      )}
    </fieldset>
  );
}
