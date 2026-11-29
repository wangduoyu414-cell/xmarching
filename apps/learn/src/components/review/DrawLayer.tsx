'use client';

import { type PointerEvent, useRef, useState } from 'react';
import type { Shape } from '@/lib/shapes';
import { ShapeLayer } from './ShapeLayer';

export type Tool = 'circle' | 'arrow' | 'line' | 'path';

export const TOOL_LABEL: Record<Tool, string> = {
  circle: '圈',
  arrow: '箭头',
  line: '直线',
  path: '手画',
};

type Point = [number, number];

/** 太小的笔画（手指点一下）不算 */
function meaningful(shape: Shape): boolean {
  switch (shape.kind) {
    case 'circle':
      return shape.r >= 8;
    case 'arrow':
    case 'line':
      return Math.hypot(shape.x2 - shape.x1, shape.y2 - shape.y1) >= 15;
    case 'path':
      return shape.points.length >= 2;
  }
}

/**
 * 在暂停的画面上画标注（WP2.11“老师逐拍点评：标注”）。坐标按画面千分比记，
 * 圆的半径按宽度千分比，竖向用画面宽高比换算，学生端对位显示（ShapeLayer）。
 */
export function DrawLayer({
  tool,
  aspect,
  shapes,
  onAdd,
}: {
  tool: Tool;
  aspect: number;
  shapes: Shape[];
  onAdd: (shape: Shape) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const start = useRef<Point | null>(null);
  const [draft, setDraft] = useState<Shape | null>(null);

  const at = (event: PointerEvent): Point => {
    const rect = box.current!.getBoundingClientRect();
    return [
      ((event.clientX - rect.left) / rect.width) * 1000,
      ((event.clientY - rect.top) / rect.height) * 1000,
    ];
  };
  const make = (a: Point, b: Point, previous: Shape | null): Shape => {
    switch (tool) {
      case 'circle':
        return {
          kind: 'circle',
          x: a[0],
          y: a[1],
          r: Math.hypot(b[0] - a[0], (b[1] - a[1]) / aspect),
        };
      case 'arrow':
      case 'line':
        return { kind: tool, x1: a[0], y1: a[1], x2: b[0], y2: b[1] };
      case 'path': {
        const points = previous?.kind === 'path' ? previous.points : [a];
        const last = points[points.length - 1];
        return Math.hypot(b[0] - last[0], b[1] - last[1]) > 12
          ? { kind: 'path', points: [...points, b] }
          : { kind: 'path', points };
      }
    }
  };

  return (
    <div
      ref={box}
      className="absolute inset-0 cursor-crosshair touch-none"
      onPointerDown={(event) => {
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          // 个别浏览器在合成事件上会拒绝捕获，不影响画
        }
        const p = at(event);
        start.current = p;
        setDraft(make(p, p, null));
      }}
      onPointerMove={(event) => {
        const from = start.current;
        if (!from) return;
        const p = at(event);
        setDraft((previous) => make(from, p, previous));
      }}
      onPointerUp={(event) => {
        const from = start.current;
        if (!from) return;
        start.current = null;
        const shape = make(from, at(event), draft);
        setDraft(null);
        if (meaningful(shape)) onAdd(shape);
      }}
      onPointerCancel={() => {
        start.current = null;
        setDraft(null);
      }}
    >
      <ShapeLayer shapes={draft ? [...shapes, draft] : shapes} aspect={aspect} />
    </div>
  );
}
