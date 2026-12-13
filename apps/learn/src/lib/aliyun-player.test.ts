import { afterEach, expect, it, vi } from 'vitest';
import type { AliyunSource } from './aliyun-player';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function fixture() {
  vi.resetModules();
  const { mountAliyunPlayer } = await import('./aliyun-player');
  vi.useFakeTimers();
  vi.stubEnv('NEXT_PUBLIC_ALIPLAYER_LICENSE_DOMAIN', 'school.test');
  vi.stubEnv('NEXT_PUBLIC_ALIPLAYER_LICENSE_KEY', 'test-web-license');
  const scripts: HTMLScriptElement[] = [];
  const media = Object.assign(new EventTarget(), {
    pause: vi.fn(),
    load: vi.fn(),
    hasAttribute: () => true,
    removeAttribute: vi.fn(),
  });
  const host = {
    querySelector: () => media,
    appendChild: vi.fn(),
    replaceChildren: vi.fn(),
  } as unknown as HTMLDivElement;
  const options = vi.fn();
  const dispose = vi.fn();
  const off = vi.fn();
  let error: () => void;
  let loaded: () => void;
  class FakePlayer {
    constructor(config: unknown, ready: () => void) {
      options(config);
      loaded = ready;
    }
    on(_event: string, handler: () => void) {
      error = handler;
    }
    off = off;
    dispose = dispose;
  }
  vi.stubGlobal('window', Object.assign(new EventTarget(), { Aliplayer: FakePlayer }));
  vi.stubGlobal(
    'document',
    Object.assign(new EventTarget(), {
      createElement: (tag: string) =>
        tag === 'script' ? { remove: vi.fn() } : { querySelector: () => media },
      head: { appendChild: (script: HTMLScriptElement) => scripts.push(script) },
      querySelector: () => ({ nonce: 'page-nonce' }),
    }),
  );
  const ready = vi.fn();
  const failed = vi.fn();
  function mount(overrides?: Partial<AliyunSource>) {
    return mountAliyunPlayer(
      host,
      {
        videoId: 'movie-one',
        playAuth: 'private-playauth',
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
        ...overrides,
      },
      ready,
      failed,
    );
  }
  async function load() {
    const script = scripts.at(-1)!;
    script.onload?.(new Event('load'));
    await vi.advanceTimersByTimeAsync(0);
  }
  return {
    scripts,
    options,
    mount,
    load,
    fail: () => error(),
    init: () => loaded(),
    dispose,
    off,
    ready,
    failed,
    media,
    host,
  };
}

it('缺少授权、字段无效或凭证过期时不加载 SDK 或尝试直链', async () => {
  const f = await fixture();
  f.mount({ playAuth: null });
  f.mount({ videoId: ' ' });
  f.mount({ expiresAt: 'invalid' });
  f.mount({ expiresAt: new Date(Date.now()).toISOString() });
  expect(f.failed).toHaveBeenLastCalledWith(expect.stringContaining('已过期'));
  vi.stubEnv('NEXT_PUBLIC_ALIPLAYER_LICENSE_KEY', '');
  f.mount();
  expect(f.failed).toHaveBeenLastCalledWith(expect.stringContaining('授权'));
  expect(f.failed).toHaveBeenCalledTimes(5);
  expect(f.scripts).toHaveLength(0);
});

it('共享一次脚本加载，切课后只有新凭证可启动，播放器禁用非私有流和默认控件', async () => {
  const f = await fixture();
  const previous = f.mount();
  previous();
  const stop = f.mount({ videoId: 'movie-two', playAuth: 'new-auth' });
  expect(f.scripts).toHaveLength(1);
  expect(f.scripts[0]).toMatchObject({
    src: 'https://g.alicdn.com/apsara-media-box/imp-web-player/2.40.0/aliplayer-min.js',
    nonce: 'page-nonce',
    integrity: expect.stringMatching(/^sha384-/),
    crossOrigin: 'anonymous',
    referrerPolicy: 'no-referrer',
  });
  await f.load();
  expect(f.options).toHaveBeenCalledOnce();
  const config = f.options.mock.calls[0]![0];
  expect(config).toMatchObject({
    vid: 'movie-two',
    playauth: 'new-auth',
    format: 'm3u8',
    encryptType: 1,
    playConfig: { EncryptType: 'AliyunVoDEncryption' },
    license: { domain: 'school.test', key: 'test-web-license' },
    encryptionFallback: false,
    skinLayout: false,
    autoplay: false,
    authTimeout: 60,
  });
  expect(config).not.toHaveProperty('source');
  f.init();
  await vi.advanceTimersByTimeAsync(0);
  expect(f.ready).toHaveBeenCalledWith(f.media);
  expect(f.media).toMatchObject({ controls: false, disablePictureInPicture: true });
  stop();
  stop();
  f.fail();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(f.failed).not.toHaveBeenCalled();
  expect(f.dispose).toHaveBeenCalledOnce();
  expect(f.off).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it('加载超时后允许重新加载。初始化期间失权即使 ready 迟到也不恢复', async () => {
  const f = await fixture();
  f.mount();
  await vi.advanceTimersByTimeAsync(15_000);
  expect(f.failed).toHaveBeenCalledOnce();
  expect(f.scripts[0]!.remove).toHaveBeenCalledOnce();
  const stop = f.mount();
  expect(f.scripts).toHaveLength(2);
  await f.load();
  stop();
  f.init();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(f.ready).not.toHaveBeenCalled();
  expect(f.failed).toHaveBeenCalledOnce();
  expect(f.dispose).toHaveBeenCalledOnce();
});

it.each(['timeout', 'error', 'expiry', 'restore'])(
  '在 %s 时断开媒体、销毁实例且不泄露凭证',
  async (reason) => {
    const f = await fixture();
    const stop = f.mount();
    await f.load();
    if (reason === 'timeout') await vi.advanceTimersByTimeAsync(25_000);
    else {
      f.init();
      await vi.advanceTimersByTimeAsync(0);
      if (reason === 'error') f.fail();
      if (reason === 'expiry') await vi.advanceTimersByTimeAsync(60_000);
      if (reason === 'restore') {
        vi.setSystemTime(Date.now() + 61_000);
        window.dispatchEvent(new Event('pageshow'));
      }
    }
    expect(f.failed).toHaveBeenCalledOnce();
    expect(JSON.stringify(f.failed.mock.calls)).not.toContain('private-playauth');
    expect(f.media.pause).toHaveBeenCalledOnce();
    expect(f.media.removeAttribute).toHaveBeenCalledWith('src');
    expect(f.media.load).toHaveBeenCalledOnce();
    expect(f.host.replaceChildren).toHaveBeenCalledOnce();
    expect(f.dispose).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
    stop();
  },
);
