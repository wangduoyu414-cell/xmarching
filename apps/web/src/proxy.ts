import createMiddleware from 'next-intl/middleware';
import { NextResponse, type NextRequest } from 'next/server';
import { chinesePrefixes } from './i18n/prefixes';
import { routing } from './i18n/routing';

// Next 16 起 middleware 改名为 proxy：没有语言前缀的地址按浏览器语言跳到对应语言
const localize = createMiddleware(routing);
export default function proxy(request: NextRequest) {
  // 学堂 /learn 是另一个应用（线上由网关转发），不加语言前缀；注意不能误伤 /learning
  if (/^\/learn(?:\/|$)/.test(request.nextUrl.pathname)) return NextResponse.next();
  const response = localize(request);
  // Keep next-intl's locale headers and cookies. The internal alias is resolved by
  // beforeFiles, so a standalone server cannot proxy this rewrite back to itself.
  const prefix = request.nextUrl.pathname.split('/')[1];
  if (
    Object.values(chinesePrefixes).some((value) => value === '/' + prefix) &&
    response.headers.has('x-middleware-rewrite')
  ) {
    response.headers.delete('x-middleware-rewrite');
    response.headers.set('x-middleware-next', '1');
  }
  return response;
}

export const config = {
  matcher: ['/((?!api|_next|_vercel|.*\\..*).*)'],
};
