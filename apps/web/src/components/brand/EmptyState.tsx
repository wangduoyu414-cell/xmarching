import type { ReactNode } from 'react';
import { SystemIllustration, type EmptyIllustration } from './SystemIllustration';

/** 散开的队员：几个点围成一个松散的圈，像队形还没集合 */
const DOTS: [number, number, 'brass' | 'navy' | 'red'][] = [
  [30, 18, 'brass'],
  [52, 12, 'navy'],
  [74, 22, 'brass'],
  [86, 44, 'red'],
  [78, 68, 'brass'],
  [54, 80, 'navy'],
  [30, 72, 'brass'],
  [16, 50, 'navy'],
];
const FILL = { brass: '#b48a45', navy: '#1a3a5c', red: '#b8322e' };

/** 空状态：一组散开的点 + 一句说明，可以带一个按钮 */
export function EmptyState({
  text,
  action,
  illustration,
}: {
  text: string;
  action?: ReactNode;
  illustration?: EmptyIllustration;
}) {
  return (
    <div className="flex min-w-0 flex-col items-center border border-dashed border-line bg-card px-4 py-8 text-center [overflow-wrap:anywhere] sm:px-6 lg:py-14">
      {illustration ? (
        <SystemIllustration name={illustration} />
      ) : (
        <svg viewBox="0 0 100 92" aria-hidden="true" className="h-20 w-24">
          <circle cx={50} cy={46} r={30} fill="none" stroke="#ddd5c4" strokeDasharray="3 5" />
          {DOTS.map(([x, y, tone]) => (
            <circle key={`${x}-${y}`} cx={x} cy={y} r={5} fill={FILL[tone]} />
          ))}
        </svg>
      )}
      <p className="mt-4 max-w-sm text-muted">{text}</p>
      {action && <div className="mt-5 max-w-full">{action}</div>}
    </div>
  );
}
