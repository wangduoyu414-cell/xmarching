'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { Plus, Wrench } from 'lucide-react';
import { useState } from 'react';
import { Section, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import { sectionLabel } from '@/lib/learn';
import { siteHref } from '@/lib/session';

const SECTIONS = ['PERCUSSION', 'BRASS', 'GUARD', 'CONDUCTOR', 'PIT'];

/**
 * 本团装备墙维护（WP2.5 / FR-57）：
 * 仅乐团管理员/教练可添加在用装备（POST /teams/{id}/gear）或切换在用/退役状态（PATCH /team-gear/{id}）。
 * 支持从官网装备页“我们也在用”携带 ?gearId= 直达预选。
 */
export function TeamGearPanel({
  teamId,
  initialGearId,
}: {
  teamId: string;
  initialGearId?: string;
}) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [gearModelId, setGearModelId] = useState(initialGearId ?? '');
  const [sectionCode, setSectionCode] = useState('PERCUSSION');
  const [sinceYear, setSinceYear] = useState(String(new Date().getFullYear()));
  const [adding, setAdding] = useState(Boolean(initialGearId));

  const teamGear = useQuery({
    queryKey: ['team-gear', teamId],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/teams/{id}/gear', {
          params: { path: { id: teamId }, query: { pageSize: 100, lang: 'zh-CN' } },
        }),
      ),
  });

  const catalog = useQuery({
    queryKey: ['gear-catalog', search],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/gear', {
          params: {
            query: {
              pageSize: 50,
              lang: 'zh-CN',
              ...(search.trim() ? { q: search.trim() } : {}),
            },
          },
        }),
      ),
    enabled: adding,
  });

  const add = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/teams/{id}/gear', {
          params: { path: { id: teamId }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: {
            gearModelId,
            ...(sectionCode ? { sectionCode } : {}),
            ...(sinceYear && Number(sinceYear) >= 1950 ? { sinceYear: Number(sinceYear) } : {}),
          },
        }),
      ),
    onSuccess: () => {
      setAdding(false);
      void queryClient.invalidateQueries({ queryKey: ['team-gear', teamId] });
    },
  });

  const toggleStatus = useMutation({
    mutationFn: ({
      id,
      version,
      status,
    }: {
      id: string;
      version: number;
      status: 'IN_USE' | 'RETIRED';
    }) =>
      call(() =>
        api.PATCH('/api/v1/team-gear/{id}', {
          params: { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { version, status },
        }),
      ),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['team-gear', teamId] }),
  });

  const items = teamGear.data?.items ?? [];
  const options = catalog.data?.items ?? [];

  return (
    <Section
      title="本团装备墙"
      more={
        <button
          type="button"
          onClick={() => setAdding((v) => !v)}
          className="inline-flex items-center gap-1 text-sm font-semibold text-navy"
        >
          <Plus aria-hidden="true" className="size-4" />
          {adding ? '收起' : '添加装备'}
        </button>
      }
    >
      {adding && (
        <div className="card mb-3 space-y-3 p-4 text-sm">
          <p className="font-semibold text-navy">登记乐团正在使用的器材/装备</p>
          <label className="block font-semibold">
            搜索装备型号
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="输入型号或品牌关键词筛选"
              className="mt-1 block h-10 w-full rounded-[3px] border border-line bg-surface px-3 font-normal"
            />
          </label>
          <label className="block font-semibold">
            选择装备
            <select
              value={gearModelId}
              onChange={(e) => setGearModelId(e.target.value)}
              className="mt-1 block h-10 w-full rounded-[3px] border border-line bg-surface px-2 font-normal"
            >
              <option value="">请选择一件装备…</option>
              {initialGearId && !options.some((o) => o.id === initialGearId) && (
                <option value={initialGearId}>已从官网装备页带入（{initialGearId.slice(-6)}）</option>
              )}
              {options.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                  {g.brand?.name ? ` · ${g.brand.name}` : ''}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block font-semibold">
              使用声部
              <select
                value={sectionCode}
                onChange={(e) => setSectionCode(e.target.value)}
                className="mt-1 block h-10 w-full rounded-[3px] border border-line bg-surface px-2 font-normal"
              >
                <option value="">全团通用</option>
                {SECTIONS.map((s) => (
                  <option key={s} value={s}>
                    {sectionLabel(s)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block font-semibold">
              起始年份
              <input
                type="number"
                min={1950}
                max={2035}
                value={sinceYear}
                onChange={(e) => setSinceYear(e.target.value)}
                className="mt-1 block h-10 w-full rounded-[3px] border border-line bg-surface px-3 font-normal"
              />
            </label>
          </div>
          {add.isError && <p className="text-zhu">{errorText(add.error)}</p>}
          <button
            type="button"
            disabled={!gearModelId || add.isPending}
            onClick={() => add.mutate()}
            className="btn btn-flag btn-sm disabled:opacity-50"
          >
            {add.isPending ? '保存中…' : '添加到装备墙'}
          </button>
        </div>
      )}

      {teamGear.isPending ? (
        <Skeleton rows={2} />
      ) : items.length ? (
        <ul className="space-y-2">
          {items.map((g) => {
            const active = g.status === 'IN_USE';
            return (
              <li
                key={g.id}
                className="card-flat flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
              >
                <div className="min-w-0 flex-1">
                  <a
                    href={siteHref(`/gear/${g.gearSlug}`)}
                    className="inline-flex items-center gap-1.5 font-semibold text-navy hover:underline"
                  >
                    <Wrench aria-hidden="true" className="size-3.5 shrink-0" />
                    <span className="truncate">{g.gearName}</span>
                  </a>
                  <p className="mt-0.5 text-xs text-muted">
                    {[
                      g.sectionCode ? sectionLabel(g.sectionCode) : null,
                      g.sinceYear ? `${g.sinceYear} 年起` : null,
                      active ? '在用' : '已退役',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={toggleStatus.isPending}
                  onClick={() =>
                    toggleStatus.mutate({
                      id: g.id,
                      version: g.version,
                      status: active ? 'RETIRED' : 'IN_USE',
                    })
                  }
                  className={clsx(
                    'btn btn-sm',
                    active ? 'btn-ghost' : 'btn-navy',
                  )}
                >
                  {active ? '标为退役' : '恢复在用'}
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-muted">
          还没有登记本团在用装备。添加后会同步出现在官网乐团页的“在用装备墙”和装备页的“我们也在用”。
        </p>
      )}
      {toggleStatus.isError && <p className="mt-2 text-xs text-zhu">{errorText(toggleStatus.error)}</p>}
    </Section>
  );
}
