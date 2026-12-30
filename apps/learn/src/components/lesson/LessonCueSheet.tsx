'use client';

import { memo, useMemo, useState } from 'react';
import { clsx } from 'clsx';
import type { createSeatTrack, SeatPoint, SeatStep, TimelineV1 } from '@xmarching/timeline';
import { sectionLabel } from '@/lib/learn';
import { personalCues } from '../studio/drill/personal-cues';

export type LessonSeat = { id: string; index: number; label: string; section: string };
type SeatTrack = ReturnType<typeof createSeatTrack>;

type SeatProps = {
  seats: LessonSeat[];
  seat?: LessonSeat;
  onSelect: (id: string) => void;
};

export function seatText(seat?: LessonSeat) {
  return seat ? seat.label + ' · ' + sectionLabel(seat.section) : '示范席位';
}

function coordinates(point: SeatPoint) {
  return point.x.toFixed(2) + ' / ' + point.z.toFixed(2);
}

/** 场地俯视，X 向右、Z 向下。等比放大两拍，短步也能看清转向。 */
function LocalPath({ current, next }: { current: SeatStep; next?: SeatStep }) {
  const center = current.end;
  if (!center || (!current.distance && !next?.distance)) return null;
  const scale = 25 / Math.max(current.distance ?? 0, next?.distance ?? 0);
  const x = (p: SeatPoint) => 32 + (p.x - center.x) * scale;
  const z = (p: SeatPoint) => 32 + (p.z - center.z) * scale;
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 64 64"
      className="size-16 shrink-0 rounded-[3px] bg-paper text-navy shadow-card"
    >
      <path d="M32 0V64M0 32H64" stroke="currentColor" strokeOpacity=".22" />
      {current.start && current.distance !== 0 && (
        <>
          <line
            x1={x(current.start)}
            y1={z(current.start)}
            x2="32"
            y2="32"
            stroke="currentColor"
            strokeWidth="2"
          />
          <circle cx={x(current.start)} cy={z(current.start)} r="2" fill="currentColor" />
        </>
      )}
      {next?.end && next.distance !== 0 && (
        <>
          <line
            x1="32"
            y1="32"
            x2={x(next.end)}
            y2={z(next.end)}
            stroke="currentColor"
            strokeWidth="2"
            strokeDasharray="4 3"
            className="text-qing"
          />
          <circle
            cx={x(next.end)}
            cy={z(next.end)}
            r="4"
            className="text-qing"
            fill="white"
            stroke="currentColor"
            strokeWidth="2"
          />
        </>
      )}
      <circle
        cx="32"
        cy="32"
        r="4.5"
        fill="var(--color-teng)"
        stroke="currentColor"
        strokeWidth="1.5"
      />
    </svg>
  );
}

function landingText({ end, distance }: SeatStep) {
  if (!end) return '点位缺失';
  const source = end.set ? '课件' : '推算';
  return coordinates(end) + ' · ' + source + (distance === 0 ? ' · 原位' : '');
}

export const SeatMotion = memo(function SeatMotion({
  track,
  count,
  total,
  finished,
  unit,
}: {
  track: SeatTrack;
  count: number;
  total: number;
  finished: boolean;
  unit: string;
}) {
  const current = track(count);
  const next = count < total ? track(count + 1) : undefined;
  return (
    <section
      aria-label="席位走位"
      className="flex items-center gap-3 border-t border-line px-4 py-3 text-caption leading-relaxed tabular-nums text-navy [overflow-wrap:anywhere] @min-[32rem]:text-sm"
    >
      {!finished && <LocalPath current={current} next={next} />}
      <div>
        <p className="text-muted">拍末落点 · X / Z（{unit}）</p>
        <p>
          <span
            aria-hidden="true"
            className="mr-1.5 inline-block size-2.5 rounded-full border border-navy bg-teng"
          />
          <strong className="mr-2">本拍 {count}</strong>
          {landingText(current)}
        </p>
        <p>
          <span
            aria-hidden="true"
            className="mr-1.5 inline-block size-2.5 rounded-full border-2 border-qing"
          />
          {next ? (
            <>
              <strong className="mr-2 text-qing">下一拍 {next.count}</strong>
              {landingText(next)}
            </>
          ) : (
            '已到最后一拍'
          )}
        </p>
      </div>
    </section>
  );
});

export function SeatPicker({ seats, seat, onSelect }: SeatProps) {
  const [section, setSection] = useState('');
  const sections = [...new Set(seats.map((s) => s.section))];
  const visible =
    section && sections.includes(section) ? seats.filter((s) => s.section === section) : seats;
  const list = (
    <div
      className={clsx(
        'grid max-h-64 grid-cols-2 gap-1.5 overflow-y-auto py-1 sm:grid-cols-3',
        (seats.length === 4 || seats.length > 6) && '@min-[32rem]:grid-cols-4',
      )}
    >
      {visible.map((s) => (
        <button
          key={s.id}
          type="button"
          aria-pressed={s.id === seat?.id}
          onClick={() => onSelect(s.id)}
          className={clsx(
            'min-h-11 min-w-0 cursor-pointer rounded-[3px] border px-2 text-left font-semibold [overflow-wrap:anywhere] focus-visible:-outline-offset-2',
            s.id === seat?.id
              ? 'border-navy bg-navy text-white'
              : 'border-line text-navy hover:border-navy hover:bg-surface',
          )}
        >
          {seatText(s)}
        </button>
      ))}
    </div>
  );
  return (
    <section
      aria-label="选择课时席位"
      className="@container border-t border-line px-4 py-2 text-sm"
    >
      <div className="flex min-h-11 items-center justify-between gap-2">
        <p className="min-w-0 font-semibold text-navy [overflow-wrap:anywhere]">{seatText(seat)}</p>
        {seat && (
          <button
            type="button"
            className="min-h-11 shrink-0 cursor-pointer text-xs text-muted underline underline-offset-4 hover:text-navy"
            onClick={() => onSelect('')}
          >
            清除选择
          </button>
        )}
      </div>
      {seats.length > 6 ? (
        <details>
          <summary className="xm-disclosure min-h-11 cursor-pointer py-3 text-navy">
            按声部选择 · 共 {seats.length} 席
          </summary>
          <select
            aria-label="筛选声部"
            value={sections.includes(section) ? section : ''}
            className="mb-1 h-11 w-full rounded-[3px] bg-surface px-2"
            onChange={(e) => setSection(e.target.value)}
          >
            <option value="">全部声部</option>
            {sections.map((code) => (
              <option key={code} value={code}>
                {sectionLabel(code)}
              </option>
            ))}
          </select>
          {list}
        </details>
      ) : (
        list
      )}
    </section>
  );
}

/** 拍号表示正在练习的拍，位置取该拍结束时的落点。翻页和定位都以主播放器的时间轴为准。 */
export function LessonCueSheet({
  timeline,
  seats,
  seat,
  onSelect,
  track,
  count,
  from,
  onSeek,
}: SeatProps & {
  timeline: TimelineV1;
  track?: SeatTrack;
  count: number;
  from: number;
  onSeek: (beat: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const sheet = useMemo(() => {
    if (!open || !seat || !track) return null;
    try {
      const page = personalCues(timeline, seat.id, from);
      const rows = page.rows
        .filter((row) => !from || row.beat > from)
        .map((row) => ({
          ...row,
          ...track(row.beat),
        }));
      return { ...page, rows };
    } catch {
      return null;
    }
  }, [timeline, seat, track, from, open]);

  return (
    <details
      className="card-flat mx-4 min-w-0 px-4 py-1 text-sm lg:mx-0"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="xm-disclosure title min-h-11 cursor-pointer py-3 text-[0.9375rem] text-navy [overflow-wrap:anywhere]">
        按课时席位查看走位表 · {seatText(seat)}
      </summary>
      <p className="mb-2 text-sm leading-relaxed text-muted">
        按老师指定的编号选席，编号不代表真实成员身份。点拍号回到拍首。表内为拍末落点，标有队形编号的是课件点，其余坐标按相邻点位推算。
      </p>
      {!seats.length ? (
        <p role="status" className="mb-3 text-muted">
          本课时没有可用且唯一的席位编号与队形点位。
        </p>
      ) : (
        <label className="mb-3 block">
          课时席位编号
          <select
            className="mt-1 h-11 w-full rounded-[3px] bg-surface px-2"
            value={seat?.id ?? ''}
            onChange={(event) => onSelect(event.target.value)}
          >
            <option value="">示范席位</option>
            {seats.map((s) => (
              <option key={s.id} value={s.id}>
                {seatText(s)}
              </option>
            ))}
          </select>
        </label>
      )}
      {open && seat && !sheet && (
        <p role="status" className="my-3 text-zhu-text">
          该席位的站位数据暂不可用，请老师核对。
        </p>
      )}
      {sheet && seat && (
        <>
          {(sheet.incomplete || sheet.rows.some((row) => row.distance == null)) && (
            <p role="status" className="my-3 text-zhu-text">
              部分点位缺失，无法确认的走位留空。请老师核对版本和方向。
            </p>
          )}
          <div className="overflow-x-auto">
            <table className="cue-sheet text-caption sm:text-sm">
              <caption className="mb-2 text-left font-semibold [overflow-wrap:anywhere]">
                {seat.label} · 第 {count} 拍 · 单位 {sheet.unit}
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
                  <tr
                    key={row.beat}
                    aria-current={row.beat === count ? 'step' : undefined}
                    className={clsx(
                      'border-t border-line',
                      row.beat === count &&
                        'bg-teng-soft font-semibold text-navy shadow-[inset_3px_0_var(--color-teng)]',
                    )}
                  >
                    <th scope="row">
                      <button
                        type="button"
                        className="min-h-11 min-w-11 text-left text-navy underline underline-offset-4"
                        onClick={() => onSeek(Math.max(0, row.beat - 1))}
                      >
                        {row.beat || '起点'}
                        {row.end?.set ? ' · ' + row.end.set : ''}
                      </button>
                    </th>
                    <td className="whitespace-nowrap font-num text-sm sm:text-base">
                      {row.end ? coordinates(row.end) : '缺失'}
                    </td>
                    <td>{row.distance == null ? '—' : row.direction}</td>
                    <td className="font-num text-sm sm:text-base">
                      {row.distance?.toFixed(2) ?? '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {(from > 0 || sheet.next != null) && (
            <div className="my-2 flex justify-between">
              <button
                type="button"
                className="btn btn-ghost"
                disabled={!from}
                onClick={() => onSeek(Math.max(0, from - 32))}
              >
                前 32 拍
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={sheet.next == null}
                onClick={() => {
                  if (sheet.next != null) onSeek(sheet.next);
                }}
              >
                后 32 拍
              </button>
            </div>
          )}
        </>
      )}
    </details>
  );
}
