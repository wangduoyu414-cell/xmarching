'use client';

import dynamic from 'next/dynamic';

/** 编辑器用到 window、localStorage 和 3D 播放器，只在浏览器里加载（`ssr: false` 只能写在客户端组件里） */
export const DrillEditorLoader = dynamic(
  () => import('./DrillEditor').then((m) => m.DrillEditor),
  { ssr: false },
);
