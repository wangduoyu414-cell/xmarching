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
import { initialScope, managementScopes, scopeKey, scopeName, selectedScope } from './manage-scope';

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
  return (
    <main className="academy-columns pb-8 [overflow-wrap:anywhere]">
      <AppBar title="学校与乐团管理" back="/teach" />
      {loading ? (
        <Skeleton rows={4} />
      ) : !me ? (
        <LoginCard body="学校和乐团的管理员登录后，在这里处理入团、邀请码和成员。" />
      ) : scopes.isPending ? (
        <Skeleton rows={4} />
      ) : scopes.isError ? (
        <ErrorState error={scopes.error} retry={() => void scopes.refetch()} />
      ) : (
        <Management
          key={JSON.stringify([me.id, initial, initialGearId])}
          roles={scopes.data}
          initial={initial}
          initialGearId={initialGearId}
        />
      )}
    </main>
  );
}

function Management({
  roles,
  initial,
  initialGearId,
}: {
  roles: ScopeRole[];
  initial?: string;
  initialGearId?: string;
}) {
  const list = managementScopes(roles);
  // 无指定目标的装备入口只预填首次进入的乐团，不能把旧团的操作带到新团。
  const [entry] = useState(() => initialScope(list, initial));
  const [picked, setPicked] = useState(entry);
  const scope = selectedScope(list, picked);
  if (!list.length)
    return (
      <Empty
        title={picked ? '原管理范围已不可用' : '你还没有管理的学校或乐团'}
        body="乐团管理员、学校管理员由上一级管理员或平台运营设置。认领乐团通过后，你会成为乐团管理员。"
      />
    );

  return (
    <>
      {!scope && (
        <p role="alert" className="mx-4 mt-3 rounded-[4px] bg-surface p-3 text-sm">
          原管理范围已不可用，请重新选择要管理的学校、乐团或区域。
        </p>
      )}
      {list.length > 3 ? (
        <label className="mx-4 mt-3 flex min-w-0 items-center gap-3 text-sm font-semibold">
          管理范围
          <select
            aria-label="选择管理范围"
            className="h-11 min-w-0 flex-1 rounded-btn border border-line bg-white px-2 text-base"
            value={scope ? scopeKey(scope) : ''}
            onChange={(e) => setPicked(e.target.value)}
          >
            {!scope && (
              <option value="" disabled>
                请选择
              </option>
            )}
            {list.map((s) => (
              <option key={scopeKey(s)} value={scopeKey(s)}>
                {TYPE_LABEL[s.type]} · {scopeName(s, list)}
              </option>
            ))}
          </select>
        </label>
      ) : (
        (list.length > 1 || !scope) && (
          <div role="group" aria-label="选择管理范围" className="flex flex-wrap gap-2 px-4 pt-3">
            {list.map((s) => (
              <button
                key={scopeKey(s)}
                type="button"
                aria-pressed={s === scope}
                onClick={() => setPicked(scopeKey(s))}
                className={clsx(
                  'min-h-11 max-w-full break-words rounded-[3px] px-3 text-sm font-semibold',
                  s === scope
                    ? 'bg-navy text-white'
                    : 'bg-card text-muted shadow-[0_0_0_1px_var(--color-line)]',
                )}
              >
                {TYPE_LABEL[s.type]} · {scopeName(s, list)}
              </button>
            ))}
          </div>
        )
      )}
      {scope && (
        // 按范围整体重建子树，换校、换团后旧团选择、邀请码和装备编辑均不沿用。
        <div key={scopeKey(scope)}>
          <p className="break-words px-4 pt-3 text-sm text-muted">
            {TYPE_LABEL[scope.type]} · {scopeName(scope, list)} · 你是{ROLE_LABEL[scope.role]}
          </p>
          {scope.type === 'TEAM' ? (
            <TeamPanel
              teamId={scope.id}
              initialGearId={picked === entry ? initialGearId : undefined}
            />
          ) : scope.type === 'SCHOOL' ? (
            <SchoolPanel schoolId={scope.id} />
          ) : (
            <RegionPanel regionCode={scope.id} />
          )}
        </div>
      )}
    </>
  );
}
