import { clsx } from 'clsx';

/**
 * 步骤条：像行进图谱的 SET 1、SET 2……（docs/04 §2.2 队形点阵的“步骤条”用法）。
 * 已走过的点实心字标蓝，当前点旗红，后面的点空心。
 */
export function StepBar({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="flex">
      {steps.map((label, index) => (
        <li key={label} className="relative min-w-0 flex-1 [overflow-wrap:anywhere]">
          {index > 0 && (
            <span
              aria-hidden="true"
              className={clsx(
                'absolute right-1/2 top-2.5 h-0.5 w-full',
                index <= current ? 'bg-navy' : 'bg-line',
              )}
            />
          )}
          <span
            aria-current={index === current ? 'step' : undefined}
            className={clsx(
              'relative z-10 flex flex-col items-center gap-1 text-center',
              index === current ? 'text-ink' : 'text-muted',
            )}
          >
            <span
              className={clsx(
                'size-5 rounded-full border-2 transition-colors',
                index < current && 'border-navy bg-navy',
                index === current && 'scale-110 border-accent bg-accent',
                index > current && 'border-navy bg-card',
              )}
            />
            <span className="font-num text-[11px] tracking-widest">SET {index + 1}</span>
            <span className="text-xs leading-tight">{label}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
