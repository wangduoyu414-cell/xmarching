'use client';

import { clsx } from 'clsx';
import { useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { Empty, ErrorState, LoginCard, Skeleton } from '@/components/States';
import { useMe } from '@/lib/session';
import { ROLE_LABEL, type ScopeRole, useScopes } from '@/lib/teach';
import { RegionPanel } from './RegionPanel';
import { SchoolPanel } from './SchoolPanel';
import { TeamPanel } from './TeamPanel';

type Managed = {
  type: 'REGION' | 'SCHOOL' | 'TEAM';
  id: string;
  name: string;
  role: ScopeRole['role'];
};

function managed(roles: ScopeRole[]): Managed[] {
  const out: Managed[] = [];
  const seen = new Set<string>();
  for (const r of roles) {
    const type =
      r.scopeType === 'REGION' && r.role === 'REGION_ADMIN'
        ? 'REGION'
        : r.scopeType === 'SCHOOL' && r.role === 'SCHOOL_ADMIN'
          ? 'SCHOOL'
          : r.scopeType === 'TEAM' && (r.role === 'TEAM_ADMIN' || r.role === 'TEAM_COACH')
            ? 'TEAM'
            : null;
    if (!type || seen.has(`${type}:${r.scopeId}`)) continue;
    seen.add(`${type}:${r.scopeId}`);
    out.push({ type, id: r.scopeId, name: r.name || r.label || r.scopeId, role: r.role });
  }
  return out.sort(
    (a, b) =>
      ['TEAM', 'SCHOOL', 'REGION'].indexOf(a.type) - ['TEAM', 'SCHOOL', 'REGION'].indexOf(b.type),
  );
}

const TYPE_LABEL = { REGION: '区域', SCHOOL: '学校', TEAM: '乐团' } as const;

/**
 * 学校与乐团管理（09 §2.1 `/learn/manage`，WP1.3、WP1.8）：
 * 乐团管理员处理入团申请、邀请码、成员和声部；学校管理员审核学生的学校归属；区域负责人审核新学校。
 */
export function ManageHome({
  initial,
  initialGearId,
}: {
  initial?: string;
  initialGearId?: string;
}) {
  const { me, loading } = useMe();
  const scopes = useScopes(me);
  const list = managed(scopes.data ?? []);
  const [picked, setPicked] = useState<string | null>(initial ?? null);
  const scope = list.find((s) => `${s.type}:${s.id}` === picked) ?? list[0];

  return (
    <main className="pb-8">
      <AppBar title="学校与乐团管理" back="/teach" />
      {loading || scopes.isPending ? (
        <Skeleton rows={4} />
      ) : !me ? (
        <LoginCard body="学校和乐团的管理员登录后，在这里处理入团、邀请码和成员。" />
      ) : scopes.isError ? (
        <ErrorState error={scopes.error} retry={() => void scopes.refetch()} />
      ) : !scope ? (
        <Empty
          title="你还没有管理的学校或乐团"
          body="乐团管理员、学校管理员由上一级管理员或平台运营设置。认领乐团通过后，你会成为乐团管理员。"
        />
      ) : (
        <>
          {list.length > 1 && (
            <div className="flex flex-wrap gap-2 px-4 pt-3">
              {list.map((s) => {
                const key = `${s.type}:${s.id}`;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={s === scope}
                    onClick={() => setPicked(key)}
                    className={clsx(
                      'h-9 shrink-0 rounded-[3px] px-3 text-sm font-semibold',
                      s === scope
                        ? 'bg-navy text-white'
                        : 'bg-card text-muted shadow-[0_0_0_1px_var(--color-line)]',
                    )}
                  >
                    {TYPE_LABEL[s.type]} · {s.name}
                  </button>
                );
              })}
            </div>
          )}
          <p className="px-4 pt-3 text-sm text-muted">
            {scope.name} · 你是{ROLE_LABEL[scope.role]}
          </p>
          {scope.type === 'TEAM' ? (
            <TeamPanel teamId={scope.id} initialGearId={initialGearId} />
          ) : scope.type === 'SCHOOL' ? (
            <SchoolPanel schoolId={scope.id} />
          ) : (
            <RegionPanel regionCode={scope.id} />
          )}
        </>
      )}
    </main>
  );
}
