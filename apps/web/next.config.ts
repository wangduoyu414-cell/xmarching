import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');
// 本地开发时，浏览器里的 /api 请求转发给后端；生产环境由 Nginx 转发（协作文档 §7.2）
const apiOrigin = process.env.API_ORIGIN ?? 'http://localhost:3000';

const config: NextConfig = {
  output: 'standalone',
  transpilePackages: ['@xmarching/api-types'],
  poweredByHeader: false,
  async rewrites() {
    // afterFiles：先匹配本应用自己的路由（如 /api/revalidate），没有再转发给后端
    return {
      beforeFiles: [],
      afterFiles: [{ source: '/api/:path*', destination: `${apiOrigin}/api/:path*` }],
      fallback: [],
    };
  },
};

export default withNextIntl(config);
