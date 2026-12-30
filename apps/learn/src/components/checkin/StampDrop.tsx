'use client';

import { useEffect, useRef } from 'react';
import { beijingToday, type CheckIn, dayLabel, METHOD_LABEL, useStamps } from '@/lib/checkin';
import { useMe } from '@/lib/session';
import { Seal } from './Seal';

/**
 * 打卡成功：印章落下，手机轻震（10 号计划 WP1.10）。新得到的印章跟在下面。
 * 落下用一拍（120 BPM，500ms），震动踩在印章落定的那一刻；系统设置了减少动效时不震。
 */
export function StampDrop({ checkIn, onClose }: { checkIn: CheckIn; onClose: () => void }) {
  const { me } = useMe();
  const stamps = useStamps(me);
  const close = useRef<HTMLButtonElement>(null);
  const earned = (stamps.data ?? []).filter((s) => checkIn.stampCodes.includes(s.code));
  const today = checkIn.date === beijingToday();
  // 印章册还没刷新出来时，先按编号占位
  const shown = earned.length
    ? earned.map((s) => ({ code: s.code, name: s.name, art: s.art?.url ?? null }))
    : checkIn.stampCodes.map((code) => ({ code, name: '新印章', art: null }));

  useEffect(() => {
    close.current?.focus();
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setTimeout(() => {
      if (!reduce) navigator.vibrate?.(30);
    }, 280);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="stamp-drop-title"
      className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-paper/90 px-6 py-4 backdrop-blur-[2px]"
    >
      <div className="card w-full max-w-xs px-6 pb-6 pt-8 text-center [@media(max-height:420px)]:py-3">
        <div className="relative mx-auto grid size-28 place-items-center">
          <span
            aria-hidden="true"
            className="ink-ring absolute inset-1 rounded-full border-2 border-zhu/40"
          />
          <span className="seal-drop">
            <Seal text={today ? '今日打卡' : '补卡完成'} size={96} />
          </span>
        </div>
        <p id="stamp-drop-title" className="title mt-5 text-xl">
          {today ? '打卡成功' : '补卡成功'}
        </p>
        <p className="mt-1 text-sm text-muted">
          {dayLabel(checkIn.date)} ·{' '}
          {checkIn.practiceVideoIds?.length
            ? '自我提升训练'
            : (METHOD_LABEL[checkIn.method] ?? '练习')}
        </p>
        {checkIn.stampCodes.length > 0 && (
          <div className="mt-5 border-t border-line pt-4">
            <p className="text-sm font-semibold">得到新印章</p>
            <ul className="mt-3 flex flex-wrap justify-center gap-4">
              {shown.map((stamp) => (
                <li key={stamp.code} className="flex w-20 flex-col items-center gap-1.5">
                  <Seal text={stamp.name} art={stamp.art} size={56} />
                  <span className="text-xs leading-snug text-muted">{stamp.name}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <button ref={close} type="button" onClick={onClose} className="btn btn-flag mt-6 w-full">
          好的
        </button>
      </div>
    </div>
  );
}
