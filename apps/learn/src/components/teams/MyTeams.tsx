'use client';

import { useQuery } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { ChevronRight, Tent } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { ErrorState, LoginCard, Skeleton } from '@/components/States';
import { membershipPages, useMemberships } from '@/lib/checkin';
import { useMe } from '@/lib/session';
import { TeamHome } from './TeamHome';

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
  PENDING: '等老师确认',
  CONFIRMED: '已加入',
  REJECTED: '未通过',
  LEFT: '已离开',
};

/**
 * 乐团（09 §4.3）：加入了乐团就是乐团主页（本周任务、打卡墙、队形名册、日程），
 * 在几个乐团里可以切换；下面用邀请码加入别的乐团，以及在审核中的申请。
 */
export function MyTeams({ initialTeam, focus }: { initialTeam?: string; focus?: string }) {
  const { me, loading } = useMe();
  const joined = useMemberships(me);
  const all = useQuery({
    queryKey: ['my-teams', me?.id],
    queryFn: ({ signal }) => membershipPages(signal),
    enabled: Boolean(me),
  });
  const [picked, setPicked] = useState<string | null>(initialTeam ?? null);
  const list = joined.data ?? [];
  const current = picked == null ? list[0] : list.find((m) => m.teamId === picked);
  if (current && picked == null) setPicked(current.teamId);
  const others = (all.data?.items ?? []).filter((m) => !list.some((j) => j.id === m.id));

  return (
    <main className="academy-columns pb-8 [overflow-wrap:anywhere]">
      <AppBar title="乐团" />
      {loading ? (
        <Skeleton />
      ) : !me ? (
        <LoginCard body="登录后用老师给的邀请码入团，就能看到本团的任务、打卡墙和队形名册。" />
      ) : joined.isPending ? (
        <Skeleton rows={3} />
      ) : joined.isError ? (
        <ErrorState error={joined.error} retry={() => void joined.refetch()} />
      ) : (
        <>
          {picked && !current && (
            <p role="alert" className="mx-4 mt-4 border-l-4 border-teng bg-teng-soft p-3 text-sm">
              原乐团已不可用。{list.length ? '请重新选择乐团。' : '请核对入团状态。'}
            </p>
          )}
          {list.length > 2 ? (
            <label className="mx-4 mt-3 flex items-center gap-3 text-sm font-semibold">
              我的乐团
              <select
                className="h-11 min-w-0 flex-1 rounded-btn border border-line bg-white px-2 text-base"
                value={current?.teamId ?? ''}
                onChange={(e) => setPicked(e.currentTarget.value)}
              >
                {!current && (
                  <option disabled value="">
                    请选择
                  </option>
                )}
                {list.map((member) => (
                  <option key={member.id} value={member.teamId}>
                    {member.team?.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            (list.length > 1 || !current) && (
              <div role="group" aria-label="我的乐团" className="flex flex-wrap gap-2 px-4 pt-3">
                {list.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={m === current}
                    onClick={() => setPicked(m.teamId)}
                    className={clsx(
                      'min-h-11 max-w-full rounded-btn px-3 text-sm font-semibold',
                      m === current
                        ? 'bg-navy text-white'
                        : 'bg-card text-muted shadow-[0_0_0_1px_var(--color-line)]',
                    )}
                  >
                    {m.team?.name}
                  </button>
                ))}
              </div>
            )
          )}
          {current && (
            <TeamHome
              key={current.teamId}
              membership={current}
              focus={current.teamId === initialTeam ? focus : undefined}
            />
          )}
          <div id="join-team" tabIndex={-1} className="scroll-mt-16 lg:scroll-mt-32">
            <JoinByCode first={!current} />
          </div>
          {list.length === 0 && (
            <section className="mt-4 px-4">
              <Link href="/camps" className="card-flat flex items-center gap-3 px-4 py-4">
                <Tent aria-hidden="true" className="size-5 shrink-0 text-navy" />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">没有乐团？参加学习营</span>
                  <span className="block text-sm text-muted">
                    平台按声部和水平开班，一起打卡、交作业
                  </span>
                </span>
                <ChevronRight aria-hidden="true" className="size-5 text-faint" />
              </Link>
            </section>
          )}
          {others.length > 0 && (
            <section className="mt-6 px-4">
              <h2 className="title mb-3 text-[1.0625rem]">申请和记录</h2>
              <ul className="space-y-2">
                {others.map((m) => (
                  <li
                    key={m.id}
                    className="card-flat flex items-center justify-between gap-3 px-4 py-3"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">
                        {m.team?.name ?? '乐团已注销'}
                      </span>
                      <span className="text-sm text-muted">{ROLE[m.role] ?? m.role}</span>
                    </span>
                    <span className="shrink-0 text-sm text-muted">
                      {m.graduatedAt ? '已毕业' : (STATUS[m.status] ?? m.status)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </main>
  );
}

function JoinByCode({ first }: { first: boolean }) {
  const router = useRouter();
  const [code, setCode] = useState('');
  return (
    <section className={clsx('px-4', first ? 'pt-4' : 'mt-7')}>
      <form
        className={clsx('px-4 py-5', first ? 'card' : 'card-flat')}
        onSubmit={(event) => {
          event.preventDefault();
          if (code.trim()) router.push(`/join/${encodeURIComponent(code.trim())}`);
        }}
      >
        <label htmlFor="invite-code" className="title text-[1.0625rem]">
          {first ? '用邀请码入团' : '加入其他乐团'}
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
            className={clsx(first ? 'btn btn-flag' : 'btn btn-ghost', 'disabled:opacity-50')}
          >
            查看
          </button>
        </div>
      </form>
    </section>
  );
}
