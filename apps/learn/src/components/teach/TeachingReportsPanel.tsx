'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { Download, FileSpreadsheet, Plus, Save } from 'lucide-react';
import { useState } from 'react';
import { Empty, ErrorState, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import type { ResponseData } from '@xmarching/api-types';

type Report = ResponseData<'/api/v1/manage/teaching-reports/{id}', 'get'>;

function beijingDate(offsetDays = 0): string {
  const now = new Date(Date.now() + 8 * 3_600_000 + offsetDays * 86_400_000);
  return now.toISOString().slice(0, 10);
}

const TIME_FMT = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'Asia/Shanghai',
});

/**
 * 教师学期汇报（WP2.14 / `/api/v1/manage/teaching-reports`）：
 * 按北京日历日期区间一键生成（最长 366 天、不能选未来），统计数字生成时固定，
 * 文字（标题、概述、成果亮点、下阶段计划）可编辑保存，并支持权限受控的 Excel 导出。
 */
export function TeachingReportsPanel({ teamId }: { teamId: string }) {
  const queryClient = useQueryClient();
  const [fromDate, setFromDate] = useState(() => beijingDate(-90));
  const [toDate, setToDate] = useState(() => beijingDate(0));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const list = useQuery({
    queryKey: ['teaching-reports', teamId],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/manage/teaching-reports', {
          params: { query: { teamId, pageSize: 50 } },
        }),
      ),
  });

  const create = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/manage/teaching-reports', {
          params: { header: { 'Idempotency-Key': idempotencyKey() } },
          body: { teamId, fromDate, toDate },
        }),
      ),
    onSuccess: (created) => {
      setCreating(false);
      setSelectedId(created.id);
      void queryClient.invalidateQueries({ queryKey: ['teaching-reports', teamId] });
    },
  });

  const items = list.data?.items ?? [];
  const active = items.find((r) => r.id === selectedId) ?? items[0] ?? null;
  const maxDate = beijingDate(0);

  return (
    <section className="px-4 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="title text-[1.0625rem]">学期汇报</h2>
          <p className="mt-0.5 text-xs text-muted">
            按北京时间日期范围自动汇总出勤、作业与技能记录（不含学生名单与原始点评），可编辑文字并导出
            Excel。
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreating((v) => !v)}
          className="btn btn-flag btn-sm"
        >
          <Plus aria-hidden="true" className="size-4" />
          {creating ? '收起新建' : '一键生成汇报'}
        </button>
      </div>

      {creating && (
        <div className="card mt-3 p-4 text-sm">
          <p className="font-semibold text-navy">
            选择统计周期（北京时间，首尾含当天，最多 366 天）
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto] lg:items-end">
            <label className="block font-semibold">
              开始日期
              <input
                type="date"
                value={fromDate}
                max={toDate || maxDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="mt-1 block h-10 w-full rounded-[3px] border border-line bg-surface px-3 font-normal"
              />
            </label>
            <label className="block font-semibold">
              结束日期
              <input
                type="date"
                value={toDate}
                min={fromDate}
                max={maxDate}
                onChange={(e) => setToDate(e.target.value)}
                className="mt-1 block h-10 w-full rounded-[3px] border border-line bg-surface px-3 font-normal"
              />
            </label>
            <button
              type="button"
              disabled={!fromDate || !toDate || fromDate > toDate || create.isPending}
              onClick={() => create.mutate()}
              className="btn btn-flag btn-sm h-10 disabled:opacity-50"
            >
              <FileSpreadsheet aria-hidden="true" className="size-4" />
              {create.isPending ? '生成中…' : '立即生成'}
            </button>
          </div>
          {create.isError && <p className="mt-2 text-zhu">{errorText(create.error)}</p>}
        </div>
      )}

      {list.isPending ? (
        <div className="mt-4">
          <Skeleton rows={3} />
        </div>
      ) : list.isError ? (
        <ErrorState error={list.error} retry={() => void list.refetch()} />
      ) : !items.length ? (
        <Empty
          title="还没有学期汇报"
          body="点右上角“一键生成汇报”，按本学期起止日期汇总乐团训练数据，再补充总结文字导出给学校。"
        />
      ) : (
        <div className="mt-4 grid gap-4 lg:grid-cols-[19rem_minmax(0,1fr)] lg:items-start">
          <ul className="card-flat divide-y divide-line overflow-hidden">
            {items.map((r) => {
              const current = active?.id === r.id;
              return (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(r.id)}
                    className={clsx(
                      'block w-full px-4 py-3 text-left transition-colors',
                      current ? 'bg-surface' : 'hover:bg-surface/60',
                    )}
                  >
                    <p className="truncate text-sm font-semibold text-ink">{r.title}</p>
                    <p className="mt-0.5 font-num text-xs text-muted">
                      {r.fromDate} 至 {r.toDate}
                    </p>
                    <p className="mt-0.5 text-[0.7rem] text-faint">
                      生成于 {TIME_FMT.format(new Date(r.generatedAt))}
                    </p>
                  </button>
                </li>
              );
            })}
          </ul>

          {active && (
            <ReportEditor key={`${active.id}-${active.version}`} report={active} teamId={teamId} />
          )}
        </div>
      )}
    </section>
  );
}

function ReportEditor({ report, teamId }: { report: Report; teamId: string }) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState(report.title);
  const [summary, setSummary] = useState(report.summary);
  const [achievements, setAchievements] = useState(report.achievements);
  const [nextSteps, setNextSteps] = useState(report.nextSteps);
  const [savedNotice, setSavedNotice] = useState(false);

  const save = useMutation({
    mutationFn: () =>
      call(() =>
        api.PATCH('/api/v1/manage/teaching-reports/{id}', {
          params: { path: { id: report.id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: {
            version: report.version,
            title: title.trim(),
            summary: summary.trim(),
            achievements: achievements.trim(),
            nextSteps: nextSteps.trim(),
          },
        }),
      ),
    onSuccess: () => {
      setSavedNotice(true);
      void queryClient.invalidateQueries({ queryKey: ['teaching-reports', teamId] });
    },
  });

  const dirty =
    title !== report.title ||
    summary !== report.summary ||
    achievements !== report.achievements ||
    nextSteps !== report.nextSteps;

  return (
    <div className="card space-y-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-3">
        <div className="min-w-0">
          <p className="font-num text-xs font-semibold text-faint">
            统计周期：{report.fromDate} 至 {report.toDate} · 版本 v{report.version}
          </p>
          <h3 className="title mt-0.5 text-lg text-navy">{report.title}</h3>
        </div>
        <a
          href={`/api/v1/manage/teaching-reports/${encodeURIComponent(report.id)}/export`}
          className="btn btn-ghost btn-sm shrink-0"
        >
          <Download aria-hidden="true" className="size-4" />
          导出 Excel
        </a>
      </div>

      {report.metrics.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-muted">
            自动统计（生成时固定；如需刷新统计请另生成一份）
          </p>
          <dl className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {report.metrics.map((m) => (
              <div key={m.key} className="rounded-[3px] border border-line bg-surface px-3 py-2.5">
                <dt className="text-xs text-muted">{m.label}</dt>
                <dd className="mt-0.5 font-num text-lg font-bold text-navy">
                  {m.value == null ? '—' : m.value}
                </dd>
              </div>
            ))}
          </dl>
          {report.methodology && (
            <p className="mt-2 text-xs leading-relaxed text-faint">
              口径说明：{report.methodology}
            </p>
          )}
        </div>
      )}

      <div className="space-y-3 text-sm">
        <label className="block font-semibold">
          汇报标题
          <input
            value={title}
            maxLength={200}
            onChange={(e) => {
              setTitle(e.target.value);
              setSavedNotice(false);
            }}
            className="mt-1 block h-10 w-full rounded-[3px] border border-line bg-surface px-3 font-normal"
          />
        </label>
        <label className="block font-semibold">
          本阶段总结
          <textarea
            rows={4}
            maxLength={6000}
            value={summary}
            onChange={(e) => {
              setSummary(e.target.value);
              setSavedNotice(false);
            }}
            className="mt-1 block w-full rounded-[3px] border border-line bg-surface px-3 py-2 font-normal leading-relaxed"
          />
        </label>
        <label className="block font-semibold">
          主要成果与进步
          <textarea
            rows={3}
            maxLength={6000}
            value={achievements}
            onChange={(e) => {
              setAchievements(e.target.value);
              setSavedNotice(false);
            }}
            className="mt-1 block w-full rounded-[3px] border border-line bg-surface px-3 py-2 font-normal leading-relaxed"
          />
        </label>
        <label className="block font-semibold">
          下阶段训练安排
          <textarea
            rows={3}
            maxLength={6000}
            value={nextSteps}
            onChange={(e) => {
              setNextSteps(e.target.value);
              setSavedNotice(false);
            }}
            className="mt-1 block w-full rounded-[3px] border border-line bg-surface px-3 py-2 font-normal leading-relaxed"
          />
        </label>
      </div>

      {save.isError && <p className="text-sm text-zhu">{errorText(save.error)}</p>}
      {savedNotice && (
        <p className="text-sm text-lv-deep">已保存文字修改，导出 Excel 将包含最新内容。</p>
      )}

      <div className="flex flex-wrap items-center gap-3 pt-1">
        <button
          type="button"
          disabled={!dirty || !title.trim() || save.isPending}
          onClick={() => save.mutate()}
          className="btn btn-flag btn-sm disabled:opacity-50"
        >
          <Save aria-hidden="true" className="size-4" />
          {save.isPending ? '保存中…' : '保存修改'}
        </button>
      </div>
    </div>
  );
}
