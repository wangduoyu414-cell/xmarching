import { createNavigation } from 'next-intl/navigation';
import { createElement, type ComponentProps } from 'react';
import { routing } from './routing';

/** 带语言前缀的链接与跳转，页面里一律用这里的 Link，不直接用 next/link */
const {
  Link: LocaleLink,
  redirect,
  usePathname,
  useRouter,
  getPathname,
} = createNavigation(routing);
export { redirect, usePathname, useRouter, getPathname };

// 可见链接批量预取会占用同一服务器的公开请求额度。带查询的链接还需避开前缀重写时的旧列表。
export function Link(props: ComponentProps<typeof LocaleLink>) {
  const { href } = props;
  const hasQuery =
    typeof href === 'string' ? href.includes('?') : Boolean(href.query || href.search);
  return createElement(LocaleLink, { ...props, prefetch: !hasQuery && props.prefetch === true });
}
