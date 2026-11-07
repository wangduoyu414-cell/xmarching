import { clsx } from 'clsx';

export type StampTone = 'brass' | 'red' | 'navy' | 'muted';

const TONE: Record<StampTone, string> = {
  brass: 'border-brass text-brass-dark',
  red: 'border-accent text-accent',
  navy: 'border-navy text-navy',
  muted: 'border-muted/60 text-muted',
};

/** 状态印章：双线框、略微歪着盖上去（docs/04 §5.3“状态是印章”） */
export function StatusStamp({
  tone,
  children,
  className,
}: {
  tone: StampTone;
  children: string;
  className?: string;
}) {
  return (
    <span
      className={clsx(
        'inline-block -rotate-6 whitespace-nowrap border-[3px] border-double px-2 py-0.5 font-serif text-sm font-bold tracking-[0.15em]',
        TONE[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
