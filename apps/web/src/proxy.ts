import createMiddleware from 'next-intl/middleware';
import { routing } from './i18n/routing';

// Next 16 起 middleware 改名为 proxy：没有语言前缀的地址按浏览器语言跳到对应语言
export default createMiddleware(routing);

export const config = {
  matcher: ['/((?!api|_next|_vercel|.*\\..*).*)'],
};
