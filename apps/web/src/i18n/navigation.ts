import { createNavigation } from 'next-intl/navigation';
import { routing } from './routing';

/** 带语言前缀的链接与跳转，页面里一律用这里的 Link，不直接用 next/link */
export const { Link, redirect, usePathname, useRouter, getPathname } = createNavigation(routing);
