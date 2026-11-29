/**
 * HLS 用哪种方式放：苹果的浏览器（含 iOS 微信）原生播放最稳；其他浏览器（安卓微信、桌面 Chrome）
 * 用 hls.js。桌面 Chrome 对 HLS 的 canPlayType 会说“maybe”，但不一定真能放，所以不按它判断。
 */
export function nativeHls(element: HTMLMediaElement): boolean {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  const apple = /iPhone|iPad|iPod|Macintosh/.test(ua) && !/Chrome|CriOS|FxiOS|Android/.test(ua);
  return apple && Boolean(element.canPlayType('application/vnd.apple.mpegurl'));
}
