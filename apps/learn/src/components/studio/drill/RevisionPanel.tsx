'use client';

import { useDeferredValue, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useConfirm } from '@xmarching/community-ui';
import clsx from 'clsx';
import { sectionLabel } from '@/lib/learn';
import {
  compareDrafts,
  comparisonDraft,
  positionText,
  readRevision,
  type Draft,
} from './drill-comparison';
import { forgetRevision, keepRevision, revisions } from './drill-revisions';
import { sectionColor, type RawTimeline } from './drill-model';

const field = 'mt-1 block h-11 w-full min-w-0 rounded-[3px] bg-surface px-3 text-base font-normal';
const stamp = new Intl.DateTimeFormat('zh-CN', {
  year: '2-digit',
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
type PanelProps = {
  raw: RawTimeline;
  scope: string;
  onRestore: (raw: RawTimeline) => void;
  onLocate: (setId?: string, performerId?: string) => void;
};
function storageMessage(error: unknown) {
  return error instanceof Error && !(error instanceof DOMException || error instanceof TypeError)
    ? error.message
    : '无法使用本机版本记录，请检查可用空间或浏览器存储设置。也可以导出 JSON 保留当前稿。';
}

export function RevisionPanel(props: PanelProps) {
  const [open, setOpen] = useState(false);
  return (
    <section className="card-flat mt-3 min-w-0 px-3 py-2 text-sm">
      <button
        type="button"
        className="flex min-h-11 w-full flex-wrap items-center justify-between gap-2 text-left"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className="font-semibold text-navy">工作稿版本对照</span>
        <span className="text-sm text-muted">{open ? '收起' : '本机留版与差异清单 ›'}</span>
      </button>
      {open && <Versions {...props} />}
    </section>
  );
}

function Versions({ raw, scope, onLocate, onRestore }: PanelProps) {
  const preview = useDeferredValue(raw);
  const [label, setLabel] = useState('');
  const [chosen, setChosen] = useState('');
  const [message, setMessage] = useState('');
  const cache = useQueryClient();
  const confirm = useConfirm();
  const key = ['drill-revisions', scope];
  const entries = useQuery({
    queryKey: key,
    queryFn: () => revisions(scope),
    retry: false,
    gcTime: 0,
  });
  const items = entries.data ?? [];
  const selected = items.find((r) => r.id === chosen) ?? items[0];
  const original = useQuery({
    queryKey: ['drill-revision', scope, selected?.id],
    queryFn: () => readRevision(selected!.file),
    enabled: Boolean(selected),
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
  });
  const update = useMutation({
    mutationFn: async (action: 'save' | 'remove' | 'restore') => {
      setMessage('');
      if (action === 'save') {
        const id = await keepRevision(scope, label, raw);
        setChosen(id);
        setLabel('');
        setMessage('已在本机留版，继续编辑即可对照。');
      } else if (selected && action === 'remove') {
        await forgetRevision(scope, selected.id);
        setChosen('');
        setMessage('本机留版已删除，当前稿未变。');
      } else if (selected && action === 'restore') {
        onRestore((await readRevision(selected.file)).raw);
        setMessage('已恢复到当前稿，可以点“撤销”返回。');
      }
    },
    onSuccess: () => cache.invalidateQueries({ queryKey: key }),
  });
  const error = update.error ?? entries.error ?? original.error;
  return (
    <div className="space-y-3 pb-2">
      <p className="text-sm leading-relaxed text-muted">
        留一份当前稿，再调整点位或导入新版
        JSON、CSV。留版只保存在本机浏览器，不会上传、送审或更换队员的课件。清理浏览器数据前请另存
        JSON。
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-40 flex-1 font-semibold">
          版本名称（可选）
          <input
            className={field}
            value={label}
            maxLength={64}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="例如 第 6 版 · 合排前"
          />
        </label>
        <button
          type="button"
          disabled={update.isPending || entries.isPending}
          className="btn btn-ghost disabled:opacity-50"
          onClick={() => update.mutate('save')}
        >
          留存当前稿
        </button>
      </div>
      {entries.isError && (
        <button
          type="button"
          className="min-h-11 text-sm underline"
          onClick={() => void entries.refetch()}
        >
          重读本机记录
        </button>
      )}
      {selected && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="min-w-0 w-full font-semibold sm:w-auto sm:flex-1">
            与当前稿对照
            <select
              className={field}
              value={selected.id}
              disabled={update.isPending}
              onChange={(e) => {
                setChosen(e.target.value);
                setMessage('');
                update.reset();
              }}
            >
              {items.map((r) => (
                <option value={r.id} key={r.id}>
                  {r.title} · {stamp.format(r.at)}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="btn btn-ghost disabled:opacity-50"
            disabled={update.isPending || !original.isSuccess}
            onClick={async () => {
              if (
                await confirm({
                  title: '恢复这份本机留版？',
                  body:
                    '将“' + selected.title + '”载入当前稿。恢复后可撤销，刷新后撤销记录会清空。',
                  confirmText: '恢复到当前稿',
                })
              )
                update.mutate('restore');
            }}
          >
            恢复到当前稿
          </button>
          <button
            type="button"
            className="min-h-11 px-2 font-semibold text-zhu"
            disabled={update.isPending}
            onClick={async () => {
              if (
                await confirm({
                  title: '删除这份留版？',
                  body: '“' + selected.title + '”将从本设备移除，无法恢复。当前稿不受影响。',
                  confirmText: '删除留版',
                  tone: 'danger',
                })
              )
                update.mutate('remove');
            }}
          >
            删除留版
          </button>
        </div>
      )}
      {error ? (
        <p role="alert" className="text-zhu">
          {storageMessage(error)}
        </p>
      ) : (
        message && (
          <p role="status" className="text-sm text-lv-deep">
            {message}
          </p>
        )
      )}
      {selected && original.isSuccess && (
        <Changes key={selected.id} old={original.data} raw={preview} onLocate={onLocate} />
      )}
    </div>
  );
}

/** 同一场地与原点，空心为留版，实心为现稿。只预览有点位的关键队形，不插值猜测缺失点。 */
function Overlay({ a, b, setId, search }: { a: Draft; b: Draft; setId: string; search: string }) {
  const [mode, setMode] = useState<'叠看' | '只看留版' | '只看当前稿'>('叠看');
  const left = a.timeline,
    right = b.timeline;
  const w = Math.max(left.field.width, right.field.width),
    h = Math.max(left.field.depth, right.field.depth);
  const radius = Math.max(w, h) / 105;
  const old = new Map(
    left.performers.map((p) => [
      p.id,
      Object.hasOwn(p.positions, setId) ? p.positions[setId] : undefined,
    ]),
  );
  const current = new Map(
    right.performers.map((p) => [
      p.id,
      Object.hasOwn(p.positions, setId) ? p.positions[setId] : undefined,
    ]),
  );
  const sameUnits = left.field.unit === right.field.unit;
  if (!sameUnits) return <p className="text-muted">两版场地单位不同，请分别核对坐标。</p>;
  return (
    <figure className="mt-3">
      <div role="group" aria-label="点位预览" className="mb-2 flex flex-wrap gap-2">
        {(['叠看', '只看留版', '只看当前稿'] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={value === mode}
            onClick={() => setMode(value)}
            className={clsx(
              'min-h-11 rounded-[3px] px-2 font-semibold',
              value === mode ? 'bg-navy text-white' : 'bg-surface text-navy',
            )}
          >
            {value}
          </button>
        ))}
      </div>
      <svg
        className="mx-auto max-h-64 w-full rounded-[3px] bg-surface"
        role="img"
        aria-label={'Set ' + setId + ' 留版与当前稿点位'}
        viewBox={[-w / 2 - 2 * radius, -h / 2 - 2 * radius, w + 4 * radius, h + 4 * radius].join(
          ' ',
        )}
      >
        <rect
          x={-w / 2}
          y={-h / 2}
          width={w}
          height={h}
          fill="white"
          stroke="var(--color-line)"
          strokeWidth={radius / 5}
        />
        {[...new Set([...old.keys(), ...current.keys()])].map((id) => {
          if (search && !id.toLowerCase().includes(search)) return null;
          const prev = old.get(id),
            next = current.get(id);
          const changed = prev?.[0] !== next?.[0] || prev?.[1] !== next?.[1];
          if (!changed)
            return next ? (
              <circle
                key={id}
                cx={next[0]}
                cy={next[1]}
                r={radius}
                fill="var(--color-line-strong)"
              />
            ) : null;
          return (
            <g key={id} stroke="var(--color-navy)" strokeWidth={radius / 3}>
              <title>{id}</title>
              {mode === '叠看' && prev && next && (
                <line x1={prev[0]} y1={prev[1]} x2={next[0]} y2={next[1]} />
              )}
              {mode !== '只看当前稿' && prev && (
                <circle cx={prev[0]} cy={prev[1]} r={radius * 1.15} fill="white" />
              )}
              {mode !== '只看留版' && next && (
                <circle cx={next[0]} cy={next[1]} r={radius * 1.15} fill="var(--color-teng)" />
              )}
            </g>
          );
        })}
      </svg>
      <figcaption className="mt-2 text-center text-xs text-muted">
        Set {setId} · 空心留版，黄色现稿，灰色未变。看台在下。
      </figcaption>
    </figure>
  );
}
function Changes({
  old,
  raw,
  onLocate,
}: {
  old: Draft;
  raw: RawTimeline;
  onLocate: PanelProps['onLocate'];
}) {
  const [filter, setFilter] = useState('');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(25);
  const result = useMemo(() => {
    try {
      const current = comparisonDraft(raw);
      return { current, diff: compareDrafts(old, current) };
    } catch (e) {
      return { message: storageMessage(e) };
    }
  }, [old, raw]);
  if (!result.diff)
    return (
      <p role="alert" className="text-zhu">
        {result.message}
      </p>
    );
  const { diff, current } = result;
  const set = diff.setIds.includes(filter) ? filter : '';
  const search = query.trim().toLowerCase();
  const unit =
    old.timeline.field.unit === current.timeline.field.unit
      ? current.timeline.field.unit === 'm'
        ? ' 米'
        : current.timeline.field.unit
      : '';
  const rows = diff.changes.filter(
    (c) => (!set || c.setId === set) && (!search || c.performerId?.toLowerCase().includes(search)),
  );
  const positions = diff.changes.filter((c) => c.kind === 'position');
  const shownSet = set || rows.find((row) => row.kind === 'position')?.setId;
  return (
    <div className="border-t border-line pt-3">
      <h3 className="font-semibold text-navy">
        差异清单 · {positions.length} 处点位变动，涉及 {diff.changedPositions.size} 个队员编号
      </h3>
      <p className="mt-1 break-words text-sm text-muted">
        按队员编号和 Set 编号匹配。清单核对点位、声部、动作和拍点，不会通知队员。
      </p>
      {diff.changes.length === 0 ? (
        <p className="mt-3 text-muted">当前对照范围内没有变化。</p>
      ) : (
        <>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <label className="min-w-0">
              关键队形
              <select
                value={set}
                className={field}
                onChange={(e) => {
                  setFilter(e.target.value);
                  setLimit(25);
                }}
              >
                <option value="">全部</option>
                {diff.setIds.map((id) => (
                  <option key={id} value={id}>
                    Set {id}
                  </option>
                ))}
              </select>
            </label>
            <label className="min-w-0">
              队员编号
              <input
                className={field}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setLimit(25);
                }}
                placeholder="筛选编号"
              />
            </label>
          </div>
          {shownSet && <Overlay a={old} b={current} setId={shownSet} search={search} />}
          <p className="mt-3 mb-1 text-sm text-muted">符合条件的变动 · {rows.length} 条</p>
          <ul className="max-h-80 overflow-auto divide-y divide-line">
            {rows.slice(0, limit).map((change, i) => {
              const { performerId, setId } = change;
              const member = performerId ? diff.newMembers.get(performerId) : undefined;
              const present = (!setId || diff.newSets.has(setId)) && (!performerId || member);
              return (
                <li key={i} className="flex flex-wrap items-center gap-2 py-2">
                  <div className="min-w-0 flex-1 break-words">
                    <p className="font-semibold">
                      {member && (
                        <span className="mr-1" style={{ color: sectionColor(member.section) }}>
                          ●
                        </span>
                      )}
                      {[
                        performerId,
                        member && sectionLabel(member.section),
                        setId && 'Set ' + setId,
                        change.label,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    {change.kind === 'position' && (
                      <p className="mt-0.5 text-sm text-muted">{positionText(change, unit)}</p>
                    )}
                  </div>
                  {(setId || performerId) && present && (
                    <button
                      type="button"
                      className="min-h-11 px-1 text-sm font-semibold text-navy underline"
                      onClick={() => onLocate(setId, performerId)}
                    >
                      定位现稿
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          {rows.length > limit && (
            <button
              type="button"
              className="min-h-11 px-2 text-navy underline"
              onClick={() => setLimit(limit + 25)}
            >
              继续查看
            </button>
          )}
        </>
      )}
    </div>
  );
}
