'use client';

import { useState } from 'react';
import { DRILL_LIMITS, type DrillWarning } from './drill-warnings';

const pageSize = 12;
const labels = { collision: '可能相撞', step: '步子太大', missing: '缺少点位' };

function explain(warning: DrillWarning) {
  if (warning.kind === 'missing')
    return (
      warning.performerId +
      ' 在 Set ' +
      warning.setId +
      (warning.estimate
        ? ' 缺少点位。预览按已有站位推算，请核对。'
        : ' 缺少点位。此人没有已知站位，未参与距离检查。')
    );
  const range =
    'Set ' +
    warning.fromSetId +
    (warning.fromSetId === warning.toSetId ? '' : ' → ' + warning.toSetId);
  return (
    (warning.estimated ? '推算，待确认 · ' : '') +
    range +
    (warning.kind === 'collision'
      ? '，' +
        warning.a +
        ' 与 ' +
        warning.b +
        ' 在第 ' +
        warning.atBeat +
        ' 拍附近相距 ' +
        warning.distanceM +
        ' 米'
      : '，' + warning.performerId + ' 每拍走 ' + warning.perBeatM + ' 米')
  );
}

export function DrillWarnings({
  warnings,
  onLocate,
}: {
  warnings: DrillWarning[];
  onLocate: (setId: string, performerId: string) => void;
}) {
  const [page, setPage] = useState(0);
  const pages = Math.ceil(warnings.length / pageSize);
  const current = Math.max(0, Math.min(page, pages - 1));
  return (
    <section className="card px-4 py-3 text-sm" aria-label="队形提示">
      <p className="title text-base">提示（只提醒，不阻止保存）</p>
      <p className="mt-1 text-muted">
        {warnings.length ? '共 ' + warnings.length + ' 条。' : '没有发现可能相撞或步子太大的地方。'}
        间距小于 {DRILL_LIMITS.collisionM} 米或每拍超过 {DRILL_LIMITS.maxStepMPerBeat}{' '}
        米会提醒。连续贴近只报最近的一次。
      </p>
      {warnings.length > 0 && (
        <ul className="mt-2 divide-y divide-line">
          {warnings.slice(current * pageSize, (current + 1) * pageSize).map((w, i) => {
            const setId = w.kind === 'missing' ? w.setId : w.toSetId;
            const id = w.kind === 'collision' ? w.a : w.performerId;
            return (
              <li key={i} className="flex items-center gap-2 py-1">
                <span
                  className="tag shrink-0"
                  style={{
                    ['--tag' as string]:
                      w.kind === 'collision' ? 'var(--color-zhu)' : 'var(--color-teng-text)',
                  }}
                >
                  {labels[w.kind]}
                </span>
                <span className="min-w-0 flex-1 break-words">{explain(w)}</span>
                <button
                  type="button"
                  className="min-h-11 min-w-11 shrink-0 font-semibold text-navy underline"
                  aria-label={'定位 ' + id + ' · Set ' + setId}
                  onClick={() => onLocate(setId, id)}
                >
                  定位
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {pages > 1 && (
        <div className="mt-2 flex items-center justify-between">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={!current}
            onClick={() => setPage(current - 1)}
          >
            上一页
          </button>
          <span aria-live="polite">
            {current + 1} / {pages}
          </span>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={current + 1 >= pages}
            onClick={() => setPage(current + 1)}
          >
            下一页
          </button>
        </div>
      )}
    </section>
  );
}
