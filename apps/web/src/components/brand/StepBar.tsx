import { clsx } from 'clsx';
import { Check } from 'lucide-react';

interface StepBarProps {
  steps: string[];
  current: number;
  onReturn?: (index: number) => void;
}

export function StepBar({ steps, current, onReturn }: StepBarProps) {
  return (
    <ol className="flex">
      {steps.map((label, index) => {
        const passed = index < current;
        const active = index === current;
        const style = clsx(
          'relative z-10 flex min-h-11 w-full flex-col items-center gap-1.5 px-0.5 text-center text-xs leading-snug [overflow-wrap:anywhere] sm:text-sm',
          active ? 'font-bold text-navy' : passed && onReturn ? 'text-navy' : 'text-muted',
        );
        const content = (
          <>
            <span
              aria-hidden="true"
              className={clsx(
                'grid size-6 shrink-0 place-items-center rounded-full border-2 font-num text-xs font-bold motion-safe:transition-colors',
                passed && 'border-navy bg-navy text-white',
                active && 'border-navy bg-brass-light text-navy ring-2 ring-navy ring-offset-2',
                index > current && 'border-line bg-card',
              )}
            >
              {passed ? <Check className="size-4" strokeWidth={3} /> : index + 1}
            </span>
            <span>{label}</span>
          </>
        );
        return (
          <li key={label} className="relative min-w-0 flex-1">
            {index > 0 && (
              <span
                aria-hidden="true"
                className={clsx(
                  'absolute right-1/2 top-3 h-0.5 w-full',
                  index <= current ? 'bg-navy' : 'bg-line',
                )}
              />
            )}
            {passed && onReturn ? (
              <button
                type="button"
                className={clsx(style, 'underline underline-offset-4 hover:text-accent')}
                onClick={() => onReturn(index)}
              >
                {content}
              </button>
            ) : (
              <span aria-current={active ? 'step' : undefined} className={style}>
                {content}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
