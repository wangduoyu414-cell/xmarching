import type { LessonPlay } from './client';

export type AliyunSource = Pick<LessonPlay, 'videoId' | 'playAuth' | 'expiresAt'>;

type Player = {
  on(event: 'error', handler: () => void): void;
  off(event: 'error', handler: () => void): void;
  dispose(): void;
};
type Constructor = new (options: Record<string, unknown>, ready: () => void) => Player;

// 只加载固定版本。使用学堂自己的控制条，无需引入会影响全站样式的 SDK 皮肤。
const SCRIPT = 'https://g.alicdn.com/apsara-media-box/imp-web-player/2.40.0/aliplayer-min.js';
const INTEGRITY = 'sha384-8DF083IsXbDdBABC+h/dgVMt6Z7iDKPK2SckJ6Mbrq66/QPXPp9jATl4lMs8lD3Q';
let pending: Promise<Constructor> | undefined;

function loadPlayer() {
  pending ??= new Promise<Constructor>((resolve, reject) => {
    const script = document.createElement('script');
    script.async = true;
    script.src = SCRIPT;
    script.integrity = INTEGRITY;
    script.crossOrigin = 'anonymous';
    script.referrerPolicy = 'no-referrer';
    const nonce = document.querySelector<HTMLScriptElement>('script[nonce]')?.nonce;
    if (nonce) script.nonce = nonce;
    const finish = () => {
      clearTimeout(timeout);
      script.onload = script.onerror = null;
    };
    const fail = () => {
      finish();
      script.remove();
      reject(new Error('Aliplayer unavailable'));
    };
    const timeout = setTimeout(fail, 15_000);
    script.onerror = fail;
    script.onload = () => {
      const Player = (window as Window & { Aliplayer?: Constructor }).Aliplayer;
      if (typeof Player !== 'function') return fail();
      finish();
      resolve(Player);
    };
    document.head.appendChild(script);
  }).catch((error) => {
    pending = undefined;
    throw error;
  });
  return pending;
}

const EXPIRED = '本次播放凭证已过期。重新获取权限后可继续学习。';
const FAILED = '加密视频暂时无法播放，请检查网络或换用新版浏览器重试。';
let sequence = 0;

/** 每份凭证只交给该次挂载。设备接管、切课和失权均销毁实例，迟到的 SDK 回调不得复活它。 */
export function mountAliyunPlayer(
  host: HTMLDivElement,
  { videoId, playAuth, expiresAt }: AliyunSource,
  ready: (video: HTMLVideoElement) => void,
  failed: (message: string) => void,
) {
  const deadline = Date.parse(expiresAt);
  const domain = process.env.NEXT_PUBLIC_ALIPLAYER_LICENSE_DOMAIN?.trim();
  const key = process.env.NEXT_PUBLIC_ALIPLAYER_LICENSE_KEY?.trim();
  let disposed = false;
  let instance: Player | undefined;
  let media: HTMLVideoElement | null = null;
  let startup: ReturnType<typeof setTimeout> | undefined;
  let expiry: ReturnType<typeof setTimeout> | undefined;

  function dispose() {
    if (disposed) return;
    disposed = true;
    clearTimeout(startup);
    clearTimeout(expiry);
    document.removeEventListener('visibilitychange', checkExpiry);
    window.removeEventListener('pageshow', checkExpiry);
    media ??= host.querySelector('video');
    media?.removeEventListener('play', checkExpiry);
    media?.removeEventListener('timeupdate', checkExpiry);
    media?.pause();
    try {
      instance?.off('error', onError);
      instance?.dispose();
    } catch {
      // SDK 尚未初始化完成或内部已销毁时，仍须断开原生媒体。
    }
    if (media?.hasAttribute('src')) {
      media.removeAttribute('src');
      media.load();
    }
    host.replaceChildren();
  }

  function fail(message: string) {
    if (disposed) return;
    dispose();
    failed(message);
  }
  function checkExpiry() {
    if (Date.now() >= deadline) fail(EXPIRED);
  }
  function onError() {
    // SDK 的错误详情可能含鉴权参数，不能直接展示或记录。
    fail(Date.now() >= deadline ? EXPIRED : FAILED);
  }
  async function start() {
    if (!videoId?.trim() || !playAuth?.trim() || !Number.isFinite(deadline))
      return fail('播放凭证不完整，请重新获取播放权限。');
    if (deadline <= Date.now()) return fail(EXPIRED);
    if (!domain || !key) return fail('加密播放器尚未配置授权，请联系课程管理员。');
    expiry = setTimeout(checkExpiry, deadline - Date.now());
    document.addEventListener('visibilitychange', checkExpiry);
    window.addEventListener('pageshow', checkExpiry);
    const Aliplayer = await loadPlayer();
    checkExpiry();
    if (disposed) return;
    const container = document.createElement('div');
    container.id = 'xm-aliyun-' + ++sequence;
    host.appendChild(container);
    startup = setTimeout(onError, 25_000);
    instance = new Aliplayer(
      {
        id: container.id,
        license: { domain, key },
        vid: videoId,
        playauth: playAuth,
        format: 'm3u8',
        encryptType: 1,
        playConfig: { EncryptType: 'AliyunVoDEncryption' },
        encryptionFallback: false,
        authTimeout: Math.max(1, Math.floor((deadline - Date.now()) / 1000)),
        width: '100%',
        height: '100%',
        autoplay: false,
        preload: true,
        playsinline: true,
        keyShortCuts: false,
        clickPause: false,
        dbClickFullscreen: false,
        disablePip: true,
        skinLayout: false,
        trackLog: false,
      },
      () => {
        // 部分环境会在构造函数返回前同步触发 ready。
        queueMicrotask(() => {
          checkExpiry();
          if (disposed) return;
          clearTimeout(startup);
          media = container.querySelector('video');
          if (!media) return onError();
          media.controls = false;
          media.disablePictureInPicture = true;
          media.addEventListener('play', checkExpiry);
          media.addEventListener('timeupdate', checkExpiry);
          ready(media);
        });
      },
    );
    instance.on('error', onError);
  }
  void start().catch(onError);
  return dispose;
}
