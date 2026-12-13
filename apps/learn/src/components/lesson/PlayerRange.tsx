import { clsx } from 'clsx';
import type { ComponentProps } from 'react';
import ui from './Player.module.css';

type Props = Omit<ComponentProps<'input'>, 'type' | 'value' | 'min' | 'max'> & {
  value: number;
  max: number;
  compact?: boolean;
};

/** 滑块仍由浏览器处理键盘与拖拽。可视轨道内缩半个把手宽，区间标记与把手中心对齐。 */
export function PlayerRange({ value, max, children, compact, className, ...props }: Props) {
  return (
    <div className={clsx(ui.range, compact && ui.compact, className)}>
      <div aria-hidden="true" className={ui.track}>
        <span className={ui.elapsed} style={{ width: (100 * value) / max + '%' }} />
        {children}
      </div>
      <input {...props} type="range" min={0} max={max} value={value} />
    </div>
  );
}
