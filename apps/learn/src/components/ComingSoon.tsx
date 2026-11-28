'use client';

import { AppBar } from './AppBar';
import { Empty } from './States';

/** 底栏和入口已经有、页面随后续模块上线的地方：说清楚会有什么，不留死链 */
export function ComingSoon({ title, body }: { title: string; body: string }) {
  return (
    <main>
      <AppBar title={title} />
      <Empty art="paused" title={`${title}即将上线`} body={body} />
    </main>
  );
}
