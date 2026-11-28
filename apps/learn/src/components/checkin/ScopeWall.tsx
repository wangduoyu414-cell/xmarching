'use client';

import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { useState } from 'react';
import { ErrorState, Section, Skeleton } from '@/components/States';
import { api, call } from '@/lib/client';
import { type Scope, type Wall } from '@/lib/checkin';

/**
 * 打卡墙（WP1.10“打卡墙：本团的点阵，打卡的人点亮”）：乐团按全团或我的声部，学习营按营。
 * 每行 8 个点，对应 8 拍；昵称只在成员允许显示时给出，否则只亮点。
 */
export function ScopeWall({ scope, today }: { scope: Scope; today: string }) {
  const [section, setSection] = useState<string | null>(null);
  const sectionCode = scope.type === 'TEAM' ? scope.membership.sectionCode : undefined;
  const wall = useQuery({
    queryKey: ['wall', scope.type, scope.id, section, today],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/check-in-walls', {
          params: {
            query: {
              scopeType: scope.type,
              scopeId: scope.id,
              date: today,
              ...(section ? { sectionCode: section } : {}),
            },
          },
        }),
      ),
  });

  return (
    <Section
      title={scope.type === 'CAMP' ? '营里的打卡墙' : '打卡墙'}
      more={
        sectionCode && (
          <div role="group" aria-label="范围" className="flex gap-1">
            {[
              { value: null, label: '全团' },
              { value: sectionCode, label: '我的声部' },
            ].map((option) => (
              <button
                key={option.label}
                type="button"
                aria-pressed={section === option.value}
                onClick={() => setSection(option.value)}
                className={clsx(
                  'h-9 rounded-[3px] px-3 text-sm font-semibold',
                  section === option.value ? 'bg-navy text-white' : 'text-muted',
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
        )
      }
    >
      {wall.isPending ? (
        <Skeleton rows={1} />
      ) : wall.isError ? (
        <ErrorState error={wall.error} retry={() => void wall.refetch()} />
      ) : (
        <WallDots wall={wall.data} />
      )}
    </Section>
  );
}

export function WallDots({ wall }: { wall: Wall }) {
  const lit = wall.points.slice(0, wall.expected || wall.points.length);
  const leave = Math.max(0, Math.min(wall.leaveCount, wall.expected - lit.length));
  const rest = Math.max(0, wall.expected - lit.length - leave);
  const dots = [
    ...lit.map((point) => ({ key: point.id, kind: 'lit' as const, name: point.displayName })),
    ...Array.from({ length: leave }, (_, i) => ({ key: `leave-${i}`, kind: 'leave' as const })),
    ...Array.from({ length: rest }, (_, i) => ({ key: `rest-${i}`, kind: 'rest' as const })),
  ];
  return (
    <div className="card-flat px-4 py-4">
      <p className="text-sm text-muted">
        今天 <span className="font-num text-lg font-semibold text-navy">{lit.length}</span>
        <span className="font-num"> / {wall.expected}</span> 人已打卡
      </p>
      {dots.length > 0 ? (
        <ul
          aria-label={`今天 ${lit.length} 人已打卡，${leave} 人请假，${rest} 人还没打卡`}
          className="mt-3 grid grid-cols-8 gap-x-2 gap-y-2.5"
        >
          {dots.map((dot) => (
            <li
              key={dot.key}
              aria-hidden="true"
              title={'name' in dot ? dot.name : undefined}
              className={clsx(
                'grid aspect-square place-items-center rounded-full text-[0.6875rem] font-semibold',
                dot.kind === 'lit' && 'bg-navy text-white',
                dot.kind === 'leave' && 'border-[1.5px] border-dashed border-line-strong',
                dot.kind === 'rest' && 'bg-surface',
              )}
            >
              {'name' in dot && dot.name ? [...dot.name][0] : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-muted">本团还没有在册的队员。</p>
      )}
      <p aria-hidden="true" className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-navy" />
          已打卡
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-full border border-dashed border-line-strong" />
          请假
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-surface" />
          还没打卡
        </span>
      </p>
    </div>
  );
}
