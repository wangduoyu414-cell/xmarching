'use client';
import { Camera } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { practiceClock, practiceReport, practiceTarget, type PracticeDemo } from '@/lib/practice';
import { observePlaybackArea } from '@/lib/media-budget';
import { useSessionPause } from '@/lib/session';

export function MirrorPractice({
  demo,
  lessonSec,
  container,
  consentId,
  onSave,
  saving,
  saved,
  onReset,
}: {
  demo: PracticeDemo;
  lessonSec?: number;
  container: HTMLDivElement | null;
  consentId?: string;
  onSave: (report: ReturnType<typeof practiceReport>) => void;
  saving: boolean;
  saved: boolean;
  onReset: () => void;
}) {
  const [phase, setPhase] = useState<'idle' | 'opening' | 'active'>('idle');
  const [seconds, setSeconds] = useState(0);
  const [status, setStatus] = useState('');
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const token = useRef(0);
  const tick = useRef(practiceClock());
  const duration = practiceTarget(demo, lessonSec);
  const result = practiceReport(seconds, duration, consentId);
  const release = useCallback(() => {
    token.current++;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
  }, []);
  const finish = useCallback(() => {
    release();
    const elapsed = tick.current(performance.now(), false, false, false);
    setSeconds(elapsed);
    setPhase('idle');
    setStatus(
      elapsed ? '跟练已停止。保存时仅发送完成度与练习秒数。' : '还没有计时。请开镜后播放示范。',
    );
  }, [release]);
  useSessionPause(() => {
    if (phase !== 'idle') finish();
  });
  useEffect(() => {
    function hide() {
      if (document.hidden && phase !== 'idle') finish();
    }
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', finish);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', finish);
    };
  }, [finish, phase]);
  useEffect(() => release, [release]);
  useEffect(() => {
    const camera = video.current;
    if (phase !== 'active' || !camera) return;
    return observePlaybackArea(camera, (visible) => {
      if (!visible && stream.current) finish();
    });
  }, [phase, finish]);
  useEffect(() => {
    if (phase !== 'active') return;
    const measure = () => {
      const track = stream.current?.getVideoTracks()[0];
      const running =
        track?.readyState === 'live' &&
        !track.muted &&
        Boolean(video.current && !video.current.paused && video.current.readyState >= 2);
      return tick.current(performance.now(), running, demo.playing, !document.hidden);
    };
    measure();
    const timer = window.setInterval(() => setSeconds(measure()), 150);
    return () => window.clearInterval(timer);
  }, [demo.playing, phase]);
  async function open() {
    if (!container || !video.current || phase !== 'idle') return;
    onReset();
    const current = ++token.current;
    setStatus('');
    setPhase('opening');
    setSeconds(0);
    tick.current = practiceClock();
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 480 },
          height: { ideal: 360 },
          frameRate: { ideal: 24 },
        },
        audio: false,
      });
      if (current !== token.current || !video.current || document.hidden) {
        media.getTracks().forEach((t) => t.stop());
        if (current === token.current) finish();
        return;
      }
      stream.current = media;
      const track = media.getVideoTracks()[0]!;
      track.addEventListener(
        'ended',
        () => {
          if (current === token.current) finish();
        },
        { once: true },
      );
      video.current.srcObject = media;
      await video.current.play();
      if (current !== token.current) return;
      setPhase('active');
      container.parentElement?.scrollIntoView({ block: 'start' });
    } catch {
      if (current !== token.current) return;
      release();
      setPhase('idle');
      setStatus('摄像头未开启。请检查浏览器权限或关闭占用摄像头的应用。');
    }
  }
  return (
    <>
      {container &&
        createPortal(
          <div
            className={
              phase === 'active'
                ? 'flex min-w-0 items-center gap-2 bg-navy pr-3 text-white'
                : 'hidden'
            }
          >
            <video
              ref={video}
              muted
              playsInline
              className="aspect-[4/3] w-[28%] max-w-44 shrink-0 -scale-x-100 object-cover [@media(max-height:480px)]:max-w-20"
            />
            <span className="min-w-0 flex-1 text-center text-xs tabular-nums sm:text-sm">
              {demo.playing ? (demo.bpm ? '跟着拍点' : '跟练中') : '等待播放'} ·{' '}
              {Math.floor(seconds)} 秒
            </span>
            <button
              type="button"
              onClick={finish}
              className="min-h-11 shrink-0 rounded-[3px] bg-white px-3 text-sm font-semibold text-navy"
            >
              结束跟练
            </button>
          </div>,
          container,
        )}
      <p className="text-sm text-muted">
        开镜后播放示范，两者同时开启才计时。跟练目标 {Number(duration.toFixed(1))}{' '}
        秒。画面只在此设备显示。
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={phase === 'idle' ? () => void open() : finish}
          disabled={!container || saving}
          className="btn btn-flag btn-sm disabled:opacity-50"
        >
          <Camera aria-hidden="true" className="size-4" />
          {phase === 'active' ? '结束跟练' : phase === 'opening' ? '取消开启' : '打开跟练镜'}
        </button>
        {seconds > 0 && (
          <span className="font-semibold">
            跟练完成度 {result.completion}% · {seconds.toFixed(1)} 秒
          </span>
        )}
        {phase === 'idle' && result.completion > 0 && !saved && (
          <button
            type="button"
            className="btn btn-navy btn-sm"
            disabled={saving}
            onClick={() => onSave(result)}
          >
            {saving ? '保存中…' : '保存跟练记录'}
          </button>
        )}
      </div>
      {status && (
        <p role="status" className="text-sm text-muted">
          {status}
        </p>
      )}
    </>
  );
}
