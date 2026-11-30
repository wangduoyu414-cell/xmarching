import type { NextConfig } from 'next';

/*
 * 学堂挂在同一域名的 /learn 下（10 号计划 §2.1）：线上由网关把 /learn 转给本应用，
 * /api 转给后端，其余路径转给官网，所以登录 Cookie 直接共用。
 * 本机单独打开 http://localhost:3081/learn 时，下面的转发让本应用自己充当网关：
 * /api 给后端，图片和登录页等其余路径给官网。线上网关不会把这些路径转到本应用，不影响线上。
 */
const apiOrigin = process.env.API_ORIGIN ?? 'http://localhost:3000';
const siteOrigin = process.env.SITE_ORIGIN ?? 'http://localhost:3001';

const config: NextConfig = {
  basePath: '/learn',
  distDir: process.env.XMARCHING_LEARN_BUILD_DIR || '.next',
  output: 'standalone',
  transpilePackages: ['@xmarching/api-types', '@xmarching/community-ui', '@xmarching/timeline'],
  poweredByHeader: false,
  async rewrites() {
    return {
      beforeFiles: [],
      afterFiles: [
        { source: '/api/:path*', destination: `${apiOrigin}/api/:path*`, basePath: false },
      ],
      fallback: [
        {
          source: '/:path((?!learn(?:/|$)).*)',
          destination: `${siteOrigin}/:path`,
          basePath: false,
        },
      ],
    };
  },
};

export default config;
