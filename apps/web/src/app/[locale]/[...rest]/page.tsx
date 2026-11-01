import { notFound } from 'next/navigation';

/** 未知地址交给本语言的 404 页面 */
export default function CatchAll() {
  notFound();
}
