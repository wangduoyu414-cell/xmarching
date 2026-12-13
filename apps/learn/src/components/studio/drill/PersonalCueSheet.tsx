'use client';
import { useState } from 'react';
import type { TimelineV1 } from '@xmarching/timeline';
import { personalCues } from './personal-cues';

export function PersonalCueSheet({ timeline }: { timeline: TimelineV1 }) {
  const [selected, setSelected] = useState('');
  const [from, setFrom] = useState(0);
  let sheet: ReturnType<typeof personalCues> | undefined;
  let error = '';
  if (selected) {
    try {
      sheet = personalCues(timeline, selected, from);
    } catch (cause) {
      error = cause instanceof Error ? cause.message : '走位表暂时不可用。';
    }
  }
  return (
    <section className="card-flat min-w-0 p-3 text-sm">
      <h2 className="title text-base text-navy">个人逐拍走位表</h2>
      <p className="mt-1 leading-relaxed text-muted">
        按当前工作稿即时更新，单位为 {timeline.field.unit}，速度 {timeline.bpm} BPM。 X、Z
        对应场地坐标，方向表示坐标增减；使用前请由负责人核准版本与队员编号。
      </p>
      <select
        aria-label="走位表队员编号"
        className="my-3 h-11 w-full rounded bg-surface px-2"
        value={selected}
        onChange={(e) => {
          setSelected(e.target.value);
          setFrom(0);
        }}
      >
        <option value="">选择队员编号</option>
        {timeline.performers.map((p, index) => (
          <option key={`${p.id}:${index}`} value={p.id}>
            {p.id}
          </option>
        ))}
      </select>
      {error && (
        <p role="alert" className="text-zhu-text">
          {error}
        </p>
      )}
      {sheet && (
        <>
          {sheet.incomplete && (
            <p role="alert" className="mb-2 text-zhu-text">
              存在缺失点位，以下包含与播放器相同的插值位置。先补齐并核对，暂勿作为正式走位指令。
            </p>
          )}
          <div className="overflow-x-auto">
            <table className="cue-sheet text-caption sm:text-sm">
              <caption className="sr-only">
                {sheet.performerId}，当前稿，{sheet.unit}
              </caption>
              <thead>
                <tr>
                  <th>拍</th>
                  <th>X / Z</th>
                  <th>移动方向</th>
                  <th>本拍距离</th>
                </tr>
              </thead>
              <tbody>
                {sheet.rows.map((r) => (
                  <tr key={r.beat} className="border-t border-line">
                    <th className="py-2 font-num text-sm text-navy sm:text-base">
                      {r.beat}
                      {r.set ? ` · ${r.set}` : ''}
                    </th>
                    <td className="whitespace-nowrap font-num text-sm sm:text-base">
                      {r.x.toFixed(2)} / {r.z.toFixed(2)}
                    </td>
                    <td>{r.direction}</td>
                    <td className="font-num text-sm sm:text-base">{r.distance.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-2 flex justify-between">
            <button
              className="btn btn-ghost btn-sm"
              disabled={from === 0}
              onClick={() => setFrom(Math.max(0, from - 32))}
            >
              前 32 拍
            </button>
            <button
              className="btn btn-ghost btn-sm"
              disabled={sheet.next === null}
              onClick={() => setFrom(sheet!.next!)}
            >
              后 32 拍
            </button>
          </div>
        </>
      )}
    </section>
  );
}
