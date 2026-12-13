'use client';

import { useEffect, useRef, useState } from 'react';
import { LIVE_AV_ENABLED, type LiveJoin } from '@/lib/live';
import { LiveMediaSession, type MediaState } from '@/lib/live-media';
import { loadTrtcMediaClient } from '@/lib/trtc-media-client';

/** Ticket changes remount this component; no device is restarted automatically. */
export function LiveMediaPanel({ ticket, canPublish }: { ticket: LiveJoin; canPublish: boolean }) {
  const current = useRef<LiveMediaSession | null>(null);
  const local = useRef<HTMLDivElement>(null),
    remote = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<MediaState>('idle');
  const [devices, setDevices] = useState({ audio: false, video: false });
  const [error, setError] = useState('');
  const [resume, setResume] = useState<(() => Promise<void>) | null>(null);
  useEffect(
    () => () => {
      void current.current?.dispose(false);
    },
    [],
  );
  useEffect(() => {
    current.current?.setCanPublish(canPublish);
  }, [canPublish]);
  const connect = async () => {
    if (!LIVE_AV_ENABLED || current.current) return;
    setError('');
    const session = new LiveMediaSession(
      ticket,
      LIVE_AV_ENABLED,
      loadTrtcMediaClient,
      {
        state: setState,
        devices: (audio, video) => setDevices({ audio, video }),
        error: setError,
        autoplay: (action) => setResume(() => action),
        remote: (video) => {
          const element = document.createElement('div');
          element.className = 'aspect-video min-h-40 rounded bg-black';
          element.setAttribute(
            'aria-label',
            video.streamType === 'sub' ? '共享屏幕' : '课堂参与者画面',
          );
          remote.current?.append(element);
          return { element, remove: () => element.remove() };
        },
      },
      canPublish,
    );
    current.current = session;
    try {
      await session.connect();
    } catch {
      setError('音视频连接失败，可继续使用同步课件。请刷新票据后重试。');
      setState('error');
      await session.dispose(false);
    }
  };
  if (!LIVE_AV_ENABLED || ticket.provider !== 'TRTC') return null;
  return (
    <section className="mt-4 rounded border border-line bg-surface p-4" aria-label="课堂音视频">
      <h2 className="font-semibold">课堂音视频</h2>
      <p className="mt-1 text-sm text-muted">
        连接后可听课。麦克风和摄像头默认关闭，需要你单独开启并允许浏览器权限。异常时仍可使用同步课件、签到和文字互动。
      </p>
      {error && (
        <p role="alert" className="mt-2 text-sm text-zhu">
          {error}
        </p>
      )}
      <p role="status" className="mt-2 text-sm">
        {
          {
            idle: '尚未连接',
            connecting: '正在连接…',
            connected: '音视频已连接',
            closed: '音视频已关闭，请刷新入场票据后重连',
            error: '音视频不可用，请刷新入场票据后重试',
          }[state]
        }
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          className="btn btn-flag btn-sm"
          type="button"
          disabled={state !== 'idle'}
          onClick={() => void connect()}
        >
          连接音视频
        </button>
        <button
          className="btn btn-ghost btn-sm"
          type="button"
          disabled={!['connecting', 'connected'].includes(state)}
          onClick={() => void current.current?.dispose()}
        >
          关闭音视频
        </button>
        {canPublish && ticket.role !== 'VIEWER' && (
          <>
            <button
              className="btn btn-ghost btn-sm"
              type="button"
              disabled={state !== 'connected'}
              onClick={() => void current.current?.audio(!devices.audio)}
            >
              {devices.audio ? '关闭麦克风' : '开启麦克风'}
            </button>
            <button
              className="btn btn-ghost btn-sm"
              type="button"
              disabled={state !== 'connected'}
              onClick={() =>
                void current.current?.video(!devices.video, local.current ?? undefined)
              }
            >
              {devices.video ? '关闭摄像头' : '开启摄像头'}
            </button>
          </>
        )}
        {resume && (
          <button
            className="btn btn-ghost btn-sm"
            type="button"
            onClick={() =>
              void resume()
                .then(() => setResume(null))
                .catch(() => setError('播放仍被浏览器阻止，请检查站点播放权限。'))
            }
          >
            允许播放课堂声音和画面
          </button>
        )}
      </div>
      <div
        ref={local}
        className={devices.video ? 'mt-3 aspect-video max-w-md bg-black' : 'hidden'}
        aria-label="本地摄像头预览"
      />
      <div ref={remote} className="mt-3 grid gap-3 sm:grid-cols-2" />
    </section>
  );
}
