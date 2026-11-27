import { clsx } from 'clsx';

/** 队形点阵站成的 X（装饰）：两列各 9 人交叉，颜色跟随 currentColor */
const DOTS = Array.from({ length: 9 }, (_, index) => 20 + index * 20);

export function DrillX({
  className,
  animated = false,
}: {
  className?: string;
  animated?: boolean;
}) {
  return (
    <svg
      viewBox="0 0 200 200"
      aria-hidden="true"
      className={clsx('overflow-visible', animated && 'drill-assemble', className)}
    >
      {DOTS.map((value) => (
        <circle key={`a${value}`} cx={value} cy={value} r={5} fill="currentColor" />
      ))}
      {DOTS.filter((value) => value !== 100).map((value) => (
        <circle key={`b${value}`} cx={value} cy={200 - value} r={5} fill="currentColor" />
      ))}
      <circle cx={100} cy={100} r={13} fill="none" stroke="currentColor" strokeDasharray="4 4" />
    </svg>
  );
}
