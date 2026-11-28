'use client';

import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call } from '@/lib/client';
import { useMe } from '@/lib/session';

const ROLE: Record<string, string> = {
  LEADER: '团长',
  TEACHER: '老师',
  COACH: '教练',
  SECTION_LEADER: '声部长',
  MEMBER: '队员',
  ALUMNI: '校友',
  STAFF: '工作人员',
};
const STATUS: Record<string, string> = {
  INVITED: '待你确认',
  PENDING: '等管理员审核',
  CONFIRMED: '已加入',
  REJECTED: '未通过',
  LEFT: '已离开',
};

/**
 * 乐团（09 §4.3）：我加入的乐团、用邀请码入团。乐团主页（通知、本周任务、打卡墙、队形名册）随打卡模块接入。
 */
export function MyTeams() {
  const { me, loading } = useMe();
  const router = useRouter();
  const [code, setCode] = useState('');
  const teams = useQuery({
    queryKey: ['my-teams'],
    queryFn: () => call(() => api.GET('/api/v1/me/team-members')),
    enabled: Boolean(me),
  });

  return (
    <main>
      <AppBar title="乐团" />
      {loading ? (
        <Skeleton />
      ) : !me ? (
        <LoginCard body="登录后用老师给的邀请码入团，就能看到本团的通知和打卡墙。" />
      ) : (
        <>
          <section className="px-4 pt-4">
            <form
              className="card px-4 py-5"
              onSubmit={(event) => {
                event.preventDefault();
                if (code.trim()) router.push(`/join/${encodeURIComponent(code.trim())}`);
              }}
            >
              <label htmlFor="invite-code" className="title text-[1.0625rem]">
                用邀请码入团
              </label>
              <p className="mt-1 text-sm text-muted">
                邀请码由老师在“学校与乐团管理”里生成，有有效期和人数上限。
              </p>
              <div className="mt-4 flex gap-2">
                <input
                  id="invite-code"
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  placeholder="例如 XM8K2Q"
                  autoCapitalize="characters"
                  className="h-12 min-w-0 flex-1 rounded-[3px] bg-surface px-3 font-num text-base tracking-widest outline-none focus:shadow-[inset_0_0_0_2px_var(--color-qing)]"
                />
                <button
                  type="submit"
                  disabled={!code.trim()}
                  className="btn btn-flag disabled:opacity-50"
                >
                  查看
                </button>
              </div>
            </form>
          </section>
          <section className="mt-6 px-4">
            <h2 className="title mb-3 text-[1.0625rem]">我的乐团</h2>
            {teams.isPending ? (
              <Skeleton rows={1} />
            ) : teams.isError ? (
              <ErrorState error={teams.error} retry={() => void teams.refetch()} />
            ) : teams.data.items.length ? (
              <ul className="space-y-2">
                {teams.data.items.map((member) => (
                  <li
                    key={member.id}
                    className="card-flat flex items-center justify-between gap-3 px-4 py-3"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">
                        {member.team?.name ?? '乐团已注销'}
                      </span>
                      <span className="text-sm text-muted">{ROLE[member.role] ?? member.role}</span>
                    </span>
                    <span className="shrink-0 text-sm text-muted">
                      {STATUS[member.status] ?? member.status}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="card-flat px-4 py-5 text-sm text-muted">还没有加入乐团。</p>
            )}
          </section>
        </>
      )}
    </main>
  );
}
