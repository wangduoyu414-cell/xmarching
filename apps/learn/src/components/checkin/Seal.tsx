import clsx from 'clsx';

/**
 * 印章（09 §10：朱红只用于印章和最重要的按钮）。
 * 后台给了印章图就用图；没有图时画一方朱文印：去掉括号里的说明，取前四个字排成两行。
 */
export function Seal({
  text,
  art,
  size = 72,
  className,
}: {
  text: string;
  art?: string | null;
  size?: number;
  className?: string;
}) {
  if (art)
    return (
      // eslint-disable-next-line @next/next/no-img-element -- 后台上传的印章图，尺寸很小
      <img
        src={art}
        alt={text}
        width={size}
        height={size}
        className={clsx('object-contain', className)}
        style={{ width: size, height: size }}
      />
    );
  const chars = [...text.replace(/[（(][^）)]*[）)]/g, '').replace(/\s+/g, '')].slice(0, 4);
  const lines = chars.length > 2 ? [chars.slice(0, 2), chars.slice(2)] : [chars];
  return (
    <span
      role="img"
      aria-label={text}
      className={clsx(
        'inline-grid shrink-0 place-items-center rounded-[6px] border-[3px] border-zhu text-zhu',
        className,
      )}
      style={{ width: size, height: size, transform: 'rotate(-4deg)' }}
    >
      <span
        aria-hidden="true"
        className="grid size-[calc(100%-6px)] place-items-center rounded-[3px] border border-zhu/60"
      >
        <span className="title leading-none" style={{ fontSize: size * 0.26 }}>
          {lines.map((line, i) => (
            <span key={i} className="block text-center tracking-[0.08em]">
              {line.join('')}
            </span>
          ))}
        </span>
      </span>
    </span>
  );
}
