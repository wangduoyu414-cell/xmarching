'use client';

import { useEffect } from 'react';
import { api, call } from '@/lib/client';

/**
 * 文章在浏览器里打开后记一次阅读。详情页有缓存，后端不在读取详情时计数（FR-6）；
 * 后端按账号或设备号 30 分钟内只计一次，开发模式下副作用执行两次也不会多算。
 */
export function ViewCounter({ slug }: { slug: string }) {
  useEffect(() => {
    call(() => api.POST('/api/v1/articles/{slug}/views', { params: { path: { slug } } })).catch(
      () => {
        // 计数失败不影响阅读
      },
    );
  }, [slug]);
  return null;
}
