import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

import { chinesePrefixes } from './src/i18n/prefixes';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');
// 本地开发时，浏览器里的 /api 请求转发给后端；生产环境由 Nginx 转发（协作文档 §7.2）
const apiOrigin = process.env.API_ORIGIN ?? 'http://localhost:3000';
// 学堂（apps/learn，basePath /learn）：本机从官网端口打开 /learn 时转给它，和线上网关一致，登录 Cookie 同源
const learnOrigin = process.env.LEARN_ORIGIN ?? 'http://localhost:3081';

const config: NextConfig = {
  distDir: process.env.XMARCHING_WEB_BUILD_DIR || '.next',
  output: 'standalone',
  transpilePackages: ['@xmarching/api-types', '@xmarching/community-ui', '@xmarching/image-editor'],
  poweredByHeader: false,
  staticPageGenerationTimeout: 240,
  async rewrites() {
    // afterFiles：先匹配本应用自己的路由（如 /api/revalidate），没有再转发给后端
    return {
      beforeFiles: [
        { source: '/learn', destination: `${learnOrigin}/learn` },
        { source: '/learn/:path*', destination: `${learnOrigin}/learn/:path*` },
        ...Object.entries(chinesePrefixes).map(([locale, prefix]) => ({
          source: prefix + '/:path*',
          destination: '/' + locale + '/:path*',
        })),
      ],
      afterFiles: [{ source: '/api/:path*', destination: `${apiOrigin}/api/:path*` }],
      fallback: [],
    };
  },
};

export default withNextIntl(config);
