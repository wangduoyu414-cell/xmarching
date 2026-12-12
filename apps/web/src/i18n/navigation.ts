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

/**
 * 中文前缀会在 beforeFiles 改写。当前 Next 版本在预取时可能把查询标为空，
 * 导致网址已切换但仍显示原列表。筛选、分页和登录回跳在点击时取数，普通导航保留预取。
 */
export function Link(props: ComponentProps<typeof LocaleLink>) {
  const { href } = props;
  const hasQuery =
    typeof href === 'string' ? href.includes('?') : Boolean(href.query || href.search);
  return createElement(LocaleLink, { ...props, prefetch: hasQuery ? false : props.prefetch });
}
