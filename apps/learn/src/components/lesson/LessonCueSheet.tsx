'use client';

import { useState } from 'react';
import type { TimelineV1 } from '@xmarching/timeline';
import { currentLessonSeat, lessonCueSeats, type LessonCueSelection } from '@/lib/lesson-cues';
import { personalCues } from '../studio/drill/personal-cues';

/** Optional text view of the same authorized lesson timeline, independent of WebGL. */
export function LessonCueSheet({ timeline, context }: { timeline: TimelineV1; context: string }) {
  const [selection, setSelection] = useState<LessonCueSelection | null>(null);
  const seats = lessonCueSeats(timeline);
  const current = currentLessonSeat(selection, context, seats);
  let sheet: ReturnType<typeof personalCues> | undefined;
  let error = '';
  if (current) {
    try {
      sheet = personalCues(timeline, current.id, current.from);
    } catch {
      error = '该席位的站位数据暂不可用，请按课时示意练习并请老师核对。';
    }
  }
  return (
    <details className="card-flat mx-4 mt-4 min-w-0 p-4 text-sm lg:mx-0">
      <summary className="cursor-pointer font-semibold">按课时席位查看走位表</summary>
      <p className="mt-2 text-muted">
        只列出本课时已发布的席位编号，请按老师指定的编号选择。编号不代表你的账号或真实成员身份。
        X、Z 表示场地坐标增减，单位为 {timeline.field.unit}；正式排练仍需老师核对版本和方向。
      </p>
      {!seats.length ? (
        <p role="status" className="mt-3 text-muted">
          本课时没有可用且唯一的席位编号与队形点位，仍可使用原有播放器和拍点表。
        </p>
      ) : (
        <label className="mt-3 block">
          课时席位编号
          <select
            className="mt-1 h-11 w-full rounded bg-surface px-2"
            value={current?.id ?? ''}
            onChange={(event) => setSelection({ context, id: event.target.value, from: 0 })}
          >
            <option value="">请按编号选择席位</option>
            {seats.map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>
        </label>
      )}
      {error && (
        <p role="status" className="mt-3 text-zhu">
          {error}
        </p>
      )}
      {sheet && current && (
        <>
          {sheet.incomplete && (
            <p role="status" className="mt-3 text-zhu">
              部分点位缺失，表中含与播放器相同的推算位置；请老师核对后再用于排练。
            </p>
          )}
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left font-num">
              <caption className="text-left font-semibold">
                席位 {sheet.performerId} · {sheet.unit}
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
                {sheet.rows.map((row) => (
                  <tr key={row.beat} className="border-t border-line">
                    <th className="py-1">
                      {row.beat}
                      {row.set ? ` · ${row.set}` : ''}
                    </th>
                    <td>
                      {row.x.toFixed(2)} / {row.z.toFixed(2)}
                    </td>
                    <td>{row.direction}</td>
                    <td>{row.distance.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-2 flex justify-between">
            <button
              className="btn btn-ghost btn-sm"
              disabled={current.from === 0}
              onClick={() => setSelection({ ...current, from: Math.max(0, current.from - 32) })}
            >
              前 32 拍
            </button>
            <button
              className="btn btn-ghost btn-sm"
              disabled={sheet.next === null}
              onClick={() => setSelection({ ...current, from: sheet!.next! })}
            >
              后 32 拍
            </button>
          </div>
        </>
      )}
    </details>
  );
}
