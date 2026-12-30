'use client';

import { audioOptions } from '@/lib/media-budget';

import { Mic, Square } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { clock } from '@/lib/homework';
import { recordingCapture } from '@/lib/recording-capture';
import { useSessionPause } from '@/lib/session';
import { audioTake, recordingHint, type AudioRecorderState } from './audio-recording';

/** 浏览器能录哪种：iOS 是 mp4，安卓和电脑多是 webm */
function pickType(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function')
    return undefined;
  return ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find((t) =>
    MediaRecorder.isTypeSupported(t),
  );
}

const MAX_SECONDS = 300;

/**
 * 录音（WP2.11“学生录制并上传”）：点一下开始，再点一下停；最长 5 分钟。
 * 录音只在手机上，停下后先自己听一遍再交。不支持录音的浏览器，改从手机里选一个录音文件。
 */
export function AudioRecorder({
  kind,
  onRecorded,
  assertAllowed,
  onStateChange,
}: {
  kind: 'voice' | 'music';
  onRecorded: (blob: Blob) => void;
  assertAllowed?: () => Promise<void>;
  onStateChange?: (state: AudioRecorderState) => void;
}) {
  const [state, setState] = useState<AudioRecorderState>('idle');
  const capturing = useRef(false);
  const transition = useCallback(
    (next: AudioRecorderState) => {
      capturing.current = Boolean(recordingHint(next));
      setState(next);
      onStateChange?.(next);
    },
    [onStateChange],
  );
  const [elapsed, setElapsed] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<number | null>(null);
  const [capture] = useState(() => recordingCapture<MediaStream>());
  const cancel = useCallback(
    (next: 'idle' | 'stopped' | 'failed') => {
      capture.cancel();
      transition(next);
    },
    [capture, transition],
  );

  useSessionPause(() => {
    if (recordingHint(state)) cancel('stopped');
  });

  useLayoutEffect(() => {
    capture.mount();
    return () => {
      capture.dispose();
      if (capturing.current) {
        capturing.current = false;
        onStateChange?.('stopped');
      }
    };
  }, [capture, onStateChange]);

  const busy = Boolean(recordingHint(state));
  useEffect(() => {
    if (!busy) return;
    const interrupt = () => cancel('stopped');
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('pagehide', interrupt);
    window.addEventListener('offline', interrupt);
    if (kind === 'voice') window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('pagehide', interrupt);
      window.removeEventListener('offline', interrupt);
      window.removeEventListener('beforeunload', warn);
    };
  }, [busy, cancel, kind]);

  useEffect(() => {
    if (state !== 'recording' || !assertAllowed) return;
    const current = recorder.current;
    let active = true;
    let checking = false;
    const verify = async () => {
      if (checking) return;
      checking = true;
      try {
        await assertAllowed();
      } catch {
        if (active && recorder.current === current) cancel('stopped');
      } finally {
        checking = false;
      }
    };
    const interval = window.setInterval(() => void verify(), 5000);
    const focus = () => void verify();
    window.addEventListener('focus', focus);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener('focus', focus);
    };
  }, [state, assertAllowed, cancel]);

  const stop = () => {
    if (timer.current) window.clearInterval(timer.current);
    timer.current = null;
    const media = recorder.current;
    if (!media || media.state === 'inactive') return;
    transition('finishing');
    try {
      media.stop();
    } catch {
      cancel('failed');
    }
  };

  const start = async () => {
    const type = pickType();
    if (!navigator.mediaDevices?.getUserMedia || type === undefined) {
      transition('unsupported');
      return;
    }
    transition('asking');
    try {
      await capture.open(
        async () => {
          await assertAllowed?.();
        },
        () => navigator.mediaDevices.getUserMedia({ audio: true }),
        (stream, current) => {
          const media = new MediaRecorder(stream, audioOptions(type, kind));
          const take = audioTake(media.mimeType || type);
          media.ondataavailable = (event) => {
            if (current()) take.append(event.data);
          };
          media.onerror = () => {
            if (current()) cancel('failed');
          };
          media.onstop = () => {
            if (!current()) return;
            const blob = take.finish();
            capture.cancel();
            if (blob) onRecorded(blob);
            transition(blob ? 'idle' : 'failed');
          };
          media.start(1000);
          recorder.current = media;
          setElapsed(0);
          transition('recording');
          const began = Date.now();
          timer.current = window.setInterval(() => {
            const seconds = Math.floor((Date.now() - began) / 1000);
            setElapsed(seconds);
            if (seconds >= MAX_SECONDS) stop();
          }, 250);
          return () => {
            if (timer.current) window.clearInterval(timer.current);
            timer.current = null;
            take.cancel();
            media.ondataavailable = null;
            media.onstop = null;
            media.onerror = null;
            recorder.current = null;
            if (media.state !== 'inactive') {
              try {
                media.stop();
              } catch {
                // recordingCapture 仍需继续释放麦克风轨道。
              }
            }
          };
        },
      );
    } catch {
      transition('denied');
    }
  };

  const discard = (
    <button
      type="button"
      className="min-h-11 px-2 text-sm font-semibold text-muted underline"
      onClick={() => cancel('idle')}
    >
      取消录音
    </button>
  );
  if (state === 'asking' || state === 'finishing')
    return (
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <p role="status">{state === 'asking' ? '正在核对授权与麦克风权限…' : '正在生成录音…'}</p>
        {discard}
      </div>
    );

  if (state === 'recording')
    return (
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={stop}
          aria-label="停止录音"
          className="grid size-16 shrink-0 place-items-center rounded-full bg-navy text-white shadow-[0_0_0_4px_var(--color-teng-soft)]"
        >
          <Square aria-hidden="true" className="size-6" fill="currentColor" />
        </button>
        <div>
          <p className="flex items-center gap-2 font-semibold">
            <span aria-hidden="true" className="size-2.5 animate-pulse rounded-full bg-zhu" />
            正在录音
          </p>
          <p className="font-num text-2xl text-navy" aria-live="off">
            {clock(elapsed * 1000)}
          </p>
        </div>
        {discard}
      </div>
    );

  return (
    <div>
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={() => void start()}
          aria-label="开始录音"
          className="grid size-16 shrink-0 place-items-center rounded-full bg-navy text-white"
        >
          <Mic aria-hidden="true" className="size-7" />
        </button>
        <p className="text-sm leading-relaxed text-muted">
          点一下开始录，再点一下停。最长 5 分钟，停下后可以先听一遍。
        </p>
      </div>
      {state === 'denied' && (
        <p className="mt-3 text-sm text-zhu-text">
          未能核实当前授权或麦克风权限，请刷新核对后重试。本次没有保存录音。
        </p>
      )}
      {state === 'failed' && (
        <p role="alert" className="mt-3 text-sm text-zhu-text">
          未能生成有效录音，请检查麦克风后重新录制。
        </p>
      )}
      {state === 'stopped' && !onStateChange && (
        <p role="status" className="mt-3 text-sm text-zhu-text">
          当前授权或连接无法确认，已停止录音并释放麦克风。本次未完成录音没有保存。
        </p>
      )}
      {state === 'unsupported' && (
        <p className="mt-3 text-sm text-muted">
          这个浏览器不能直接录音，请从手机里选一个录音文件。
        </p>
      )}
    </div>
  );
}
