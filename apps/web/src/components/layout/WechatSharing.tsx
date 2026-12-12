'use client';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';
import { api, call } from '@/lib/client';
import { useSite } from '../providers/AppProviders';
type ShareData = { title: string; desc: string; link: string; imgUrl: string };
type WechatSDK = {
  config(value: Record<string, unknown>): void;
  ready(fn: () => void): void;
  error(fn: () => void): void;
  showOptionMenu(): void;
  hideOptionMenu(): void;
  updateAppMessageShareData(d: ShareData): void;
  updateTimelineShareData(d: ShareData): void;
};
let loading: Promise<WechatSDK> | undefined;
function sdk() {
  const win = window as Window & { wx?: WechatSDK };
  if (win.wx) return Promise.resolve(win.wx);
  if (!loading)
    loading = new Promise<WechatSDK>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://res.wx.qq.com/open/js/jweixin-1.6.0.js';
      script.async = true;
      script.onload = () => (win.wx ? resolve(win.wx) : reject(new Error('SDK unavailable')));
      script.onerror = () => reject(new Error('SDK unavailable'));
      document.head.append(script);
    }).catch((error) => {
      loading = undefined;
      throw error;
    });
  return loading;
}
type ShareProps = { path: string; publicPage: boolean };
export function WechatSharing(props: ShareProps) {
  const site = useSite();
  if (!site.wechatShare) return null;
  return (
    <Suspense fallback={null}>
      <WechatMetadata {...props} />
    </Suspense>
  );
}
function WechatMetadata({ path, publicPage }: ShareProps) {
  const search = useSearchParams().toString();
  useEffect(() => {
    if (!/MicroMessenger/i.test(navigator.userAgent)) return;
    let valid = true;
    const url = new URL(location.href);
    url.hash = '';
    if (
      !publicPage ||
      [...url.searchParams.keys()].some((key) => !['year', 'type'].includes(key))
    ) {
      (window as Window & { wx?: WechatSDK }).wx?.hideOptionMenu();
      return;
    }
    async function setup() {
      const [wx, signature] = await Promise.all([
        sdk(),
        call(() =>
          api.GET('/api/v1/wechat/jssdk-config', { params: { query: { url: url.href } } }),
        ),
      ]);
      if (!valid) return;
      wx.ready(() => {
        if (!valid) return;
        const meta = (key: string) =>
          document.querySelector<HTMLMetaElement>('meta[property="og:' + key + '"]')?.content;
        const data = {
          title: meta('title') || document.title,
          desc: meta('description') || '',
          link: url.href,
          imgUrl: new URL(meta('image') || '/editions/2a84f70/brand/share-card.jpg', url.origin)
            .href,
        };
        wx.updateAppMessageShareData(data);
        wx.updateTimelineShareData(data);
        wx.showOptionMenu();
      });
      wx.error(() => {
        if (valid) wx.hideOptionMenu();
      });
      wx.config({
        ...signature,
        debug: false,
        jsApiList: [
          'updateAppMessageShareData',
          'updateTimelineShareData',
          'hideOptionMenu',
          'showOptionMenu',
        ],
      });
    }
    void setup().catch(() => {});
    return () => {
      valid = false;
      (window as Window & { wx?: WechatSDK }).wx?.hideOptionMenu();
    };
  }, [path, publicPage, search]);
  return null;
}
