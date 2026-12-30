type ConnectionHint = { saveData?: boolean; effectiveType?: string };
function networkHint() {
  if (typeof navigator === 'undefined') return undefined;
  return (navigator as Navigator & { connection?: ConnectionHint }).connection;
}

export function hlsBuffer(
  kind: 'lesson' | 'review',
  connection: ConnectionHint | undefined = networkHint(),
) {
  const review = kind === 'review';
  const limited =
    connection?.saveData || ['slow-2g', '2g', '3g'].includes(connection?.effectiveType ?? '');
  if (limited)
    return {
      capLevelToPlayerSize: true,
      startLevel: 0,
      maxBufferLength: review ? 8 : 12,
      maxMaxBufferLength: review ? 12 : 24,
      backBufferLength: review ? 8 : 12,
      maxBufferSize: (review ? 6 : 12) * 1024 * 1024,
    };
  return {
    capLevelToPlayerSize: true,
    maxBufferLength: review ? 8 : 18,
    maxMaxBufferLength: review ? 16 : 36,
    backBufferLength: review ? 8 : 18,
    maxBufferSize: (review ? 12 : 24) * 1024 * 1024,
  };
}

export function suspendPrefetch(paused: boolean, seeking: boolean, readyState: number) {
  return paused && !seeking && readyState >= 2;
}

export function releaseHlsWhenIdle(
  element: HTMLMediaElement,
  hls: { pauseBuffering(): void; resumeBuffering(): void; destroy(): void },
) {
  let suspended = false;
  const sync = () => {
    const stop = suspendPrefetch(element.paused, element.seeking, element.readyState);
    if (stop === suspended) return;
    suspended = stop;
    if (stop) hls.pauseBuffering();
    else hls.resumeBuffering();
  };
  const events = ['play', 'pause', 'loadeddata', 'canplay', 'seeking', 'seeked', 'waiting'];
  for (const event of events) element.addEventListener(event, sync);
  return () => {
    for (const event of events) element.removeEventListener(event, sync);
    hls.destroy();
  };
}

export function observePlaybackArea(element: Element, update: (visible: boolean) => void) {
  let disposed = false;
  let intersecting = true;
  let hidden = false;
  let last: boolean | undefined;
  const sync = () => {
    const visible = intersecting && !hidden && !document.hidden;
    if (disposed || visible === last) return;
    last = visible;
    update(visible);
  };
  const hide = () => {
    hidden = true;
    sync();
  };
  const show = () => {
    hidden = false;
    sync();
  };
  const observer =
    typeof IntersectionObserver === 'undefined'
      ? null
      : new IntersectionObserver((entries) => {
          const entry = entries.at(-1);
          if (!entry) return;
          intersecting = entry.isIntersecting;
          sync();
        });
  observer?.observe(element);
  document.addEventListener('visibilitychange', sync);
  window.addEventListener('pagehide', hide);
  window.addEventListener('pageshow', show);
  sync();
  return () => {
    disposed = true;
    observer?.disconnect();
    document.removeEventListener('visibilitychange', sync);
    window.removeEventListener('pagehide', hide);
    window.removeEventListener('pageshow', show);
  };
}

export function videoCanStayActive(
  visible: boolean,
  hidden: boolean,
  pictureInPicture: boolean,
  fullscreen: boolean,
) {
  return pictureInPicture || (!hidden && (visible || fullscreen));
}

export function pauseOutsideVideo(video: HTMLVideoElement) {
  let visible = true;
  let pending = 0;
  const pause = () => {
    if (video.paused) return;
    const fullscreen = Boolean(
      document.fullscreenElement?.contains(video) ||
      ('webkitDisplayingFullscreen' in video && video.webkitDisplayingFullscreen),
    );
    if (
      !videoCanStayActive(
        visible,
        document.hidden,
        document.pictureInPictureElement === video,
        fullscreen,
      )
    )
      video.pause();
  };
  const stop = observePlaybackArea(video, (value) => {
    visible = value;
    pause();
  });
  // 首交与重交的回放按钮会先切换片源，再在下一帧把播放器滚入视口。
  const afterSwitch = () => {
    cancelAnimationFrame(pending);
    if (document.hidden) return pause();
    if (!visible)
      pending = requestAnimationFrame(() => {
        pending = requestAnimationFrame(pause);
      });
  };
  video.addEventListener('playing', afterSwitch);
  video.addEventListener('leavepictureinpicture', pause);
  document.addEventListener('fullscreenchange', afterSwitch);
  return () => {
    stop();
    cancelAnimationFrame(pending);
    video.removeEventListener('playing', afterSwitch);
    video.removeEventListener('leavepictureinpicture', pause);
    document.removeEventListener('fullscreenchange', afterSwitch);
  };
}

export function releaseMedia(element: HTMLMediaElement) {
  element.pause();
  element.removeAttribute('src');
  element.load();
}
