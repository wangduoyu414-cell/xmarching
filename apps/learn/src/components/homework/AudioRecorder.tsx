'use client';

import { Mic, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { clock } from '@/lib/homework';

/** 浏览器能录哪种：iOS 是 mp4，安卓和电脑多是 webm */
function pickType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  return ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find((t) =>
    MediaRecorder.isTypeSupported(t),
  );
}

const MAX_SECONDS = 300;

/**
 * 录音（WP2.11“学生录制并上传”）：点一下开始，再点一下停；最长 5 分钟。
 * 录音只在手机上，停下后先自己听一遍再交。不支持录音的浏览器，改从手机里选一个录音文件。
 */
export function AudioRecorder({ onRecorded }: { onRecorded: (blob: Blob) => void }) {
  const [state, setState] = useState<'idle' | 'recording' | 'denied' | 'unsupported'>('idle');
  const [elapsed, setElapsed] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timer.current) window.clearInterval(timer.current);
      recorder.current?.stream.getTracks().forEach((t) => t.stop());
    },
    [],
  );

  const stop = () => {
    if (timer.current) window.clearInterval(timer.current);
    timer.current = null;
    if (recorder.current?.state === 'recording') recorder.current.stop();
  };

  const start = async () => {
    const type = pickType();
    if (!navigator.mediaDevices?.getUserMedia || type === undefined) {
      setState('unsupported');
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setState('denied');
      return;
    }
    const chunks: Blob[] = [];
    const media = new MediaRecorder(stream, { mimeType: type });
    media.ondataavailable = (event) => {
      if (event.data.size) chunks.push(event.data);
    };
    media.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      setState('idle');
      if (chunks.length) onRecorded(new Blob(chunks, { type: media.mimeType || type }));
    };
    recorder.current = media;
    media.start(1000);
    setElapsed(0);
    setState('recording');
    const began = Date.now();
    timer.current = window.setInterval(() => {
      const seconds = Math.floor((Date.now() - began) / 1000);
      setElapsed(seconds);
      if (seconds >= MAX_SECONDS) stop();
    }, 250);
  };

  if (state === 'recording')
    return (
      <div className="flex items-center gap-4">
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
        <p className="mt-3 text-sm text-zhu">
          没拿到麦克风权限。请在系统设置里允许微信或浏览器使用麦克风，或者从手机里选一个录音文件。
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
