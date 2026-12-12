'use client';

import { seconds, type TimingFields } from '@/lib/review-timing';
import { mediaMs } from '@/lib/review-flow';

export function PointInput({
  label,
  value,
  onChange,
  player,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  player: () => HTMLMediaElement | null;
  disabled?: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-end gap-2">
      <label className="min-w-24 flex-1 text-sm font-semibold">
        {label}（秒）
        <input
          inputMode="decimal"
          maxLength={14}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="mt-1 block h-11 w-full rounded-[3px] bg-surface px-3 font-num text-base font-normal"
        />
      </label>
      <button
        type="button"
        className="h-11 px-1 text-sm font-semibold text-navy underline underline-offset-4 disabled:opacity-50"
        aria-label={label + '取当前播放位置'}
        disabled={disabled}
        onClick={() => {
          const element = player();
          if (!element || element.readyState < 1) return;
          element.pause();
          onChange(seconds(mediaMs(element.currentTime)));
        }}
      >
        取当前时间
      </button>
    </div>
  );
}

export function TimingInputs({
  value,
  onChange,
  player,
  version,
  disabled,
}: {
  value: TimingFields;
  onChange: (value: TimingFields) => void;
  player: () => HTMLMediaElement | null;
  version: string;
  disabled?: boolean;
}) {
  return (
    <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_9rem]">
      <PointInput
        label={version + '第 1 拍'}
        value={value.first}
        onChange={(first) => onChange({ ...value, first })}
        player={player}
        disabled={disabled}
      />
      <label className="min-w-0 text-sm font-semibold">
        {version}实际 BPM
        <input
          value={value.speed}
          inputMode="decimal"
          maxLength={8}
          onChange={(event) => onChange({ ...value, speed: event.target.value })}
          className="mt-1 block h-11 w-full rounded-[3px] bg-surface px-3 font-num text-base font-normal"
        />
      </label>
    </div>
  );
}
