'use client';

import { approvedGuardian as findGuardian } from '@/lib/guardians';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { Camera, CheckCircle2, Copy, Mic, ShieldCheck } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { AppBar } from '@/components/AppBar';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import { useMe, useSessionPause } from '@/lib/session';
import {
  clearLatency,
  deviceKey,
  echoDelaysSec,
  gradeLoopback,
  readLatency,
  saveLatency,
  tapTimestampSec,
  type LatencyRecord,
  type LatencyStorage,
  type OutputRoute,
} from '@/lib/audio-calibration';
import { startCapture, scheduleClicks, type CaptureHandle } from '@/lib/audio-capture';
import {
  detectCapabilities,
  formatLatencyMs,
  formatSampleRate,
  formatSecureContext,
  MEDIA_RECORDER_LABELS,
  MEDIA_RECORDER_TYPES,
  mediaPermissionHint,
  type CapsEnv,
  type DeviceCapabilities,
} from '@/lib/device-caps';
import { beatSchedule, detectOnsets, mad, meanSd, median, pairHits } from '@/lib/rhythm';

type Status = 'idle' | 'running' | 'pass' | 'fair' | 'fail' | 'unsupported';
const STATUS_LABEL: Record<Status, string> = {
  idle: '未测',
  running: '进行中',
  pass: '通过',
  fair: '一般',
  fail: '不通过',
  unsupported: '不支持',
};
const STATUS_VAR: Record<Status, string> = {
  idle: 'var(--color-faint)',
  running: 'var(--color-qing)',
  pass: 'var(--color-lv-deep)',
  fair: 'var(--color-teng-text)',
  fail: 'var(--color-zhu)',
  unsupported: 'var(--color-muted)',
};

const ROUTE_LABEL: Record<OutputRoute, string> = {
  SPEAKER: '外放',
  WIRED: '有线耳机',
  BLUETOOTH: '蓝牙耳机',
};

function latencyStore(): LatencyStorage {
  try {
    return window.localStorage;
  } catch {
    return {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
    };
  }
}

function createAudioContext(): AudioContext {
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) throw new Error('这个浏览器没有 AudioContext');
  return new Ctor();
}

const MIC_CONSTRAINTS: MediaStreamConstraints = {
  audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  video: false,
};

function fmtMs(value: number): string {
  return String(Math.round(value));
}
function meanSdText(values: readonly number[]): string {
  const { mean, sd } = meanSd(values);
  return mean === null ? '—' : `平均 ${fmtMs(mean)} 毫秒，波动 ${fmtMs(sd)} 毫秒`;
}

function StepCard({
  no,
  title,
  desc,
  status,
  children,
}: {
  no: number;
  title: string;
  desc: string;
  status: Status;
  children?: ReactNode;
}) {
  return (
    <section className="card p-4">
      <div className="flex items-center gap-3">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-surface font-num text-sm font-bold text-navy">
          {no}
        </span>
        <h2 className="title min-w-0 flex-1 text-base text-navy">{title}</h2>
        <span className="tag" style={{ '--tag': STATUS_VAR[status] } as CSSProperties}>
          {STATUS_LABEL[status]}
        </span>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-muted">{desc}</p>
      {children}
    </section>
  );
}

type TapSession = { ctx: AudioContext; first: number; last: number };

const noopSubscribe = () => () => {};
const serverNullSnapshot = () => null;
const serverFalseSnapshot = () => false;
const clientTrueSnapshot = () => true;

let cachedCaps: DeviceCapabilities | null = null;
function readCapsSnapshot(): DeviceCapabilities | null {
  if (typeof window === 'undefined') return null;
  cachedCaps ??= detectCapabilities(window as unknown as CapsEnv);
  return cachedCaps;
}

let savedMemoCache: {
  epoch: number;
  route: OutputRoute;
  record: LatencyRecord | null;
} | null = null;

function readSaved(epoch: number, route: OutputRoute): LatencyRecord | null {
  if (savedMemoCache && savedMemoCache.epoch === epoch && savedMemoCache.route === route) {
    return savedMemoCache.record;
  }
  let record: LatencyRecord | null = null;
  try {
    record = readLatency(latencyStore(), deviceKey(window.navigator.userAgent), route);
  } catch {
    // 读不到就保持 null
  }
  savedMemoCache = { epoch, route, record };
  return record;
}

function capsConclusion(caps: DeviceCapabilities | null): { status: Status; detail: string } {
  if (!caps) return { status: 'running', detail: '正在检测本机能力…' };
  if (!caps.isSecureContext)
    return {
      status: 'fail',
      detail:
        '当前页面不是 HTTPS 打开的，手机上要用 HTTPS（或 localhost）打开，摄像头和麦克风才肯用。',
    };
  if (!caps.getUserMedia || !caps.audioContext)
    return {
      status: 'unsupported',
      detail: '这个浏览器缺麦克风或声音接口，校准跑不了。请换手机或电脑上的浏览器再打开。',
    };
  const missing = [
    !caps.mediaRecorder ? '录音格式检测（MediaRecorder）' : null,
    !caps.audioWorklet ? '精度较高的收音（将退回普通收音）' : null,
    !caps.webgl ? 'WebGL' : null,
  ].filter(Boolean);
  return missing.length > 0
    ? { status: 'fair', detail: `主要能力可用，但缺：${missing.join('、')}。` }
    : {
        status: 'pass',
        detail: '安全连接、麦克风、声音播放和收音能力都在，可以继续往下测。',
      };
}

export function DeviceCheckView() {
  const { me } = useMe();
  const queryClient = useQueryClient();

  const caps = useSyncExternalStore(noopSubscribe, readCapsSnapshot, serverNullSnapshot);
  const { status: capsStatus, detail: capsDetail } = capsConclusion(caps);
  const mounted = useSyncExternalStore(noopSubscribe, clientTrueSnapshot, serverFalseSnapshot);

  const [mediaStatus, setMediaStatus] = useState<Status>('idle');
  const [camDetail, setCamDetail] = useState('还没测。登录并同意摄像头说明后，再点开始测试。');
  const [micDetail, setMicDetail] = useState('还没测。开始后说话，音量条动起来就算麦克风可用。');
  const [camActive, setCamActive] = useState(false);
  const [micActive, setMicActive] = useState(false);
  const [micLevel, setMicLevel] = useState(0);

  const [route, setRoute] = useState<OutputRoute>('SPEAKER');
  const [savedEpoch, setSavedEpoch] = useState(0);
  const saved: LatencyRecord | null = useMemo(() => {
    if (!mounted || typeof window === 'undefined') return null;
    return readSaved(savedEpoch, route);
  }, [mounted, route, savedEpoch]);
  const [calibStatus, setCalibStatus] = useState<Status>('idle');
  const [calibDetail, setCalibDetail] = useState('还没测。选好输出方式，点开始校准。');
  const [calibRunning, setCalibRunning] = useState(false);
  const [tapRunning, setTapRunning] = useState(false);
  const [tapCount, setTapCount] = useState(0);

  const [loopStatus, setLoopStatus] = useState<Status>('idle');
  const [loopDetail, setLoopDetail] = useState('先在第 3 步完成外放或有线耳机校准，再跑回环自测。');
  const [loopRunning, setLoopRunning] = useState(false);

  const [copyMsg, setCopyMsg] = useState('');
  const [copyFallback, setCopyFallback] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamsRef = useRef(new Set<MediaStream>());
  const ctxsRef = useRef(new Set<AudioContext>());
  const timersRef = useRef(new Map<number, () => void>());
  const runTokenRef = useRef(0);
  const cameraEpoch = useRef(0);
  const camStreamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micCtxRef = useRef<AudioContext | null>(null);
  const micRafRef = useRef<number | null>(null);
  const camResultRef = useRef<Status | null>(null);
  const micResultRef = useRef<Status | null>(null);
  const tapsRef = useRef<number[]>([]);
  const tapSessionRef = useRef<TapSession | null>(null);

  const wait = useCallback((ms: number) => {
    return new Promise<void>((resolve) => {
      const id = window.setTimeout(
        () => {
          timersRef.current.delete(id);
          resolve();
        },
        Math.max(0, ms),
      );
      timersRef.current.set(id, resolve);
    });
  }, []);

  const cleanupAll = useCallback(() => {
    runTokenRef.current += 1;
    cameraEpoch.current += 1;
    for (const [id, resolve] of timersRef.current) {
      window.clearTimeout(id);
      resolve();
    }
    timersRef.current.clear();
    if (micRafRef.current !== null) cancelAnimationFrame(micRafRef.current);
    micRafRef.current = null;
    for (const stream of camStreamRef.current ? [camStreamRef.current] : []) {
      stream.getTracks().forEach((t) => t.stop());
    }
    for (const stream of micStreamRef.current ? [micStreamRef.current] : []) {
      stream.getTracks().forEach((t) => t.stop());
    }
    for (const stream of streamsRef.current) {
      stream.getTracks().forEach((t) => t.stop());
    }
    streamsRef.current.clear();
    camStreamRef.current = null;
    micStreamRef.current = null;
    for (const ctx of ctxsRef.current) void ctx.close().catch(() => undefined);
    ctxsRef.current.clear();
    micCtxRef.current = null;
    tapSessionRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCamActive(false);
    setMicActive(false);
    setMicLevel(0);
    setTapRunning(false);
    setCalibRunning(false);
    setLoopRunning(false);
    setCalibStatus((prev) => (prev === 'running' ? 'idle' : prev));
    setCalibDetail((prev) =>
      prev.startsWith('正在测') || prev.startsWith('跟着节拍')
        ? '还没测。选好输出方式，点开始校准。'
        : prev,
    );
    setLoopStatus((prev) => (prev === 'running' ? 'idle' : prev));
  }, []);

  // 会话核验失败、离开或切后台时立刻停掉全部设备。
  useSessionPause(cleanupAll);
  useEffect(() => {
    const onPageHide = () => cleanupAll();
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') cleanupAll();
    };
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('visibilitychange', onVisibility);
      cleanupAll();
    };
  }, [cleanupAll]);

  // 摄像头同意（与课时页跟练同一套规则，不新造）：登录后读取本人/监护人同意
  const consents = useQuery({
    queryKey: ['assessment-consents'],
    queryFn: () => call(() => api.GET('/api/v1/me/assessment-consents')),
    enabled: Boolean(me),
    retry: false,
  });
  const guardians = useQuery({
    queryKey: ['guardian-bindings'],
    queryFn: () => call(() => api.GET('/api/v1/me/guardian-bindings')),
    enabled: Boolean(me && consents.data?.some((c) => c.guardianRequired)),
    retry: false,
  });
  const guardianRequests = useQuery({
    queryKey: ['guardian-requests'],
    queryFn: () => call(() => api.GET('/api/v1/me/guardian-requests')),
    enabled: Boolean(me && consents.data?.some((c) => c.guardianRequired)),
    retry: false,
  });

  const askGuardian = useMutation({
    mutationFn: ({ guardianUserId }: { guardianUserId: string }) =>
      call(() =>
        api.POST('/api/v1/me/guardian-requests', {
          params: { header: { 'Idempotency-Key': idempotencyKey() } },
          body: { kind: 'CAMERA', guardianUserId },
        }),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['guardian-requests'] });
      void queryClient.invalidateQueries({ queryKey: ['assessment-consents'] });
    },
  });

  const updateConsent = useMutation({
    mutationFn: ({ accepted, version }: { accepted: boolean; version: number }) =>
      call(() =>
        api.PATCH('/api/v1/me/assessment-consents', {
          params: { header: { 'Idempotency-Key': idempotencyKey() } },
          body: { kind: 'CAMERA', accepted, version },
        }),
      ),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['assessment-consents'] }),
  });

  const camConsent = consents.data?.find((c) => c.kind === 'CAMERA');
  const camBlockedMinor = Boolean(camConsent?.guardianRequired && !camConsent.guardianApproved);
  const canRunCamera = Boolean(
    !updateConsent.isPending &&
    consents.isSuccess &&
    me &&
    camConsent?.enabled &&
    camConsent.accepted &&
    !camBlockedMinor,
  );
  const approvedGuardian = findGuardian(guardians.data, me?.id);
  const pendingCamReq = (guardianRequests.data ?? []).some(
    (r) => r.kind === 'CAMERA' && r.status === 'PENDING',
  );

  const updateMediaStatus = () => {
    const cam = camResultRef.current;
    const mic = micResultRef.current;
    if (cam === 'fail' || mic === 'fail') setMediaStatus('fail');
    else if (cam === 'fair' || mic === 'fair') setMediaStatus('fair');
    else if (cam === 'pass' || mic === 'pass') setMediaStatus('pass');
    else if (cam === 'running' || mic === 'running') setMediaStatus('running');
    else setMediaStatus('idle');
  };

  const stopCamera = () => {
    camStreamRef.current?.getTracks().forEach((t) => t.stop());
    if (camStreamRef.current) streamsRef.current.delete(camStreamRef.current);
    camStreamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCamActive(false);
  };

  useEffect(() => {
    if (!canRunCamera) return;
    return () => {
      cameraEpoch.current += 1;
      camStreamRef.current?.getTracks().forEach((t) => t.stop());
      camStreamRef.current = null;
      setCamActive(false);
    };
  }, [canRunCamera, me?.id]);

  const startCamera = async () => {
    if (!canRunCamera || !me) return;
    const token = cameraEpoch.current;
    if (!navigator.mediaDevices?.getUserMedia) {
      camResultRef.current = 'unsupported';
      setCamDetail('这个浏览器用不了摄像头。请换手机或电脑上的浏览器打开。');
      setMediaStatus('unsupported');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: 320, height: 240 },
        audio: false,
      });
      if (token !== cameraEpoch.current || document.hidden || camStreamRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      camStreamRef.current = stream;
      streamsRef.current.add(stream);
      setCamActive(true);
      camResultRef.current = 'running';
      updateMediaStatus();
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        if (token !== cameraEpoch.current || camStreamRef.current !== stream) return;
      }
      const track = stream.getVideoTracks()[0];
      const settings = track?.getSettings();
      const width = settings?.width ?? videoRef.current?.videoWidth;
      const height = settings?.height ?? videoRef.current?.videoHeight;
      const fps = settings?.frameRate ? `，约 ${Math.round(settings.frameRate)} fps` : '';
      const size = width && height ? `${width}×${height}` : '分辨率未知';
      camResultRef.current = 'pass';
      updateMediaStatus();
      setCamDetail(`摄像头画面正常（${size}${fps}），镜像显示中。看完点“停止摄像头”就释放。`);
    } catch (error) {
      if (token !== cameraEpoch.current) return;
      stopCamera();
      camResultRef.current = 'fail';
      updateMediaStatus();
      setCamDetail(mediaPermissionHint(error, 'camera'));
    }
  };

  const stopMic = () => {
    if (micRafRef.current !== null) cancelAnimationFrame(micRafRef.current);
    micRafRef.current = null;
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    if (micStreamRef.current) streamsRef.current.delete(micStreamRef.current);
    micStreamRef.current = null;
    if (micCtxRef.current) {
      ctxsRef.current.delete(micCtxRef.current);
      void micCtxRef.current.close().catch(() => undefined);
      micCtxRef.current = null;
    }
    setMicActive(false);
    setMicLevel(0);
  };

  const startMic = async () => {
    stopMic();
    // AudioContext 在按钮同步创建并 resume，之后才等麦克风（iOS 要求）
    let ctx: AudioContext | null = null;
    try {
      ctx = createAudioContext();
      ctxsRef.current.add(ctx);
      micCtxRef.current = ctx;
      await ctx.resume();
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('no-gum');
      const stream = await navigator.mediaDevices.getUserMedia(MIC_CONSTRAINTS);
      if (micCtxRef.current !== ctx || document.hidden) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      micStreamRef.current = stream;
      streamsRef.current.add(stream);
      setMicActive(true);
      micResultRef.current = 'running';
      updateMediaStatus();
      setMicDetail('正在听麦克风…对着手机说一句话，音量条动起来就算通过。');

      const track = stream.getAudioTracks()[0];
      const settings = track?.getSettings();
      const processingIssues = [
        settings?.echoCancellation === false ? null : '回声消除没关掉',
        settings?.noiseSuppression === false ? null : '降噪没关掉',
        settings?.autoGainControl === false ? null : '自动增益没关掉',
      ].filter(Boolean) as string[];

      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      const silent = ctx.createGain();
      silent.gain.value = 0;
      source.connect(analyser);
      analyser.connect(silent);
      silent.connect(ctx.destination);
      const buf = new Uint8Array(analyser.fftSize);
      let heard = false;
      const tick = () => {
        if (micStreamRef.current !== stream) return;
        analyser.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i += 1) {
          const v = (buf[i]! - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / buf.length);
        setMicLevel(Math.min(1, rms * 4));
        if (!heard && rms > 0.015) {
          heard = true;
          if (processingIssues.length > 0) {
            micResultRef.current = 'fair';
            setMicDetail(
              `麦克风有声音，但浏览器没关掉${processingIssues.join('、')}，后面的延迟测量可能不准。`,
            );
          } else {
            micResultRef.current = 'pass';
            setMicDetail('麦克风有声音，音量条正常，处理也都关掉了。');
          }
          updateMediaStatus();
        }
        micRafRef.current = requestAnimationFrame(tick);
      };
      micRafRef.current = requestAnimationFrame(tick);
    } catch (error) {
      if (ctx) {
        ctxsRef.current.delete(ctx);
        void ctx.close().catch(() => undefined);
        if (micCtxRef.current === ctx) micCtxRef.current = null;
      }
      setMicActive(false);
      micResultRef.current = 'fail';
      updateMediaStatus();
      setMicDetail(mediaPermissionHint(error, 'microphone'));
    }
  };

  const assertAlive = (token: number) => {
    if (token !== runTokenRef.current) throw new Error('cancelled');
  };

  type EchoRun = {
    clicks: number[];
    onsetsAbs: number[];
    delays: (number | null)[];
    count: number;
    mode: 'WORKLET' | 'SCRIPT';
    sampleRate: number;
  };

  /** 回声法整轮：先安静 0.5 秒以上，8 声间隔 0.6 秒，录到最后一声后 0.6 秒。 */
  const runEcho = async (token: number): Promise<EchoRun> => {
    const ctx = createAudioContext();
    ctxsRef.current.add(ctx);
    let stream: MediaStream | null = null;
    let capture: CaptureHandle | null = null;
    try {
      await ctx.resume();
      assertAlive(token);
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('no-gum');
      stream = await navigator.mediaDevices.getUserMedia(MIC_CONSTRAINTS);
      streamsRef.current.add(stream);
      assertAlive(token);
      capture = await startCapture(ctx, stream);
      assertAlive(token);
      const clicks = beatSchedule(ctx.currentTime + 0.7, 0.6, 8);
      scheduleClicks(ctx, clicks, 0.9);
      await wait((clicks[clicks.length - 1]! + 0.65 - ctx.currentTime) * 1000);
      assertAlive(token);
      const captured = await capture.stop();
      capture = null;
      assertAlive(token);
      const onsetsAbs = detectOnsets(captured.samples, captured.sampleRate, { quietSec: 0.5 }).map(
        (t) => t + captured.startTime,
      );
      const delays = echoDelaysSec(clicks, onsetsAbs, 0.5);
      return {
        clicks,
        onsetsAbs,
        delays,
        count: delays.filter((d) => d !== null).length,
        mode: captured.mode,
        sampleRate: captured.sampleRate,
      };
    } finally {
      if (capture) void capture.stop().catch(() => undefined);
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
        streamsRef.current.delete(stream);
      }
      ctxsRef.current.delete(ctx);
      void ctx.close().catch(() => undefined);
    }
  };

  const runCalibration = async () => {
    const token = runTokenRef.current;
    setCalibRunning(true);
    setCalibStatus('running');
    setCopyMsg('');
    try {
      if (route === 'BLUETOOTH') {
        await runTapCalibration(token);
      } else {
        setCalibDetail(
          route === 'WIRED'
            ? '正在测…把耳塞贴近麦克风，8 声响完保持安静别动。'
            : '正在测…8 声响完保持安静别动，手机放稳、麦克风别挡住。',
        );
        const run = await runEcho(token);
        assertAlive(token);
        const delaysMs = run.delays.filter((d): d is number => d !== null).map((d) => d * 1000);
        if (run.count < 6) {
          setCalibStatus('fail');
          setCalibDetail(
            `只测到 ${run.count}/8 声回声，至少要 6 声。可能音量太小、环境太吵，或浏览器把声音处理掉了，再试一次。`,
          );
          return;
        }
        const latencyMs = median(delaysMs);
        if (latencyMs === null) throw new Error('no-data');
        const record: LatencyRecord = {
          latencyMs,
          spreadMs: mad(delaysMs) ?? 0,
          count: run.count,
          method: 'ECHO',
          capture: run.mode,
          sampleRate: run.sampleRate,
          measuredAt: new Date().toISOString(),
        };
        const ok = saveLatency(
          latencyStore(),
          deviceKey(window.navigator.userAgent),
          route,
          record,
        );
        if (!ok) {
          setCalibStatus('fail');
          setCalibDetail(
            `测到了约 ${fmtMs(latencyMs)} 毫秒，但存不进本机存储（可能开了隐私模式）。`,
          );
          return;
        }
        setSavedEpoch((v) => v + 1);
        setCalibStatus('pass');
        setCalibDetail(
          `校准好：往返延迟约 ${fmtMs(latencyMs)} 毫秒（${run.count}/8 声，前后波动 ${fmtMs(record.spreadMs)} 毫秒，${run.mode === 'WORKLET' ? '收音：可用，精度较高' : '收音：精度普通'}）。已存本机，不上传。`,
        );
      }
    } catch {
      if (token !== runTokenRef.current) return;
      setCalibStatus('fail');
      setCalibDetail('校准没跑完，可能是没拿到麦克风权限或浏览器不支持声音播放。允许权限后再试。');
    } finally {
      if (token === runTokenRef.current) setCalibRunning(false);
    }
  };

  const runTapCalibration = async (token: number) => {
    const ctx = createAudioContext();
    ctxsRef.current.add(ctx);
    try {
      await ctx.resume();
      assertAlive(token);
      const first = ctx.currentTime + 0.7;
      const prep = beatSchedule(first, 0.8, 4);
      const assessed = beatSchedule(first + 4 * 0.8, 0.8, 8);
      tapsRef.current = [];
      tapSessionRef.current = { ctx, first: assessed[0]!, last: assessed[assessed.length - 1]! };
      setTapCount(0);
      setTapRunning(true);
      setCalibDetail('跟着节拍声点屏幕（不用看闪烁），正式 8 拍开始点。');
      scheduleClicks(ctx, [...prep, ...assessed], 0.9);
      await wait((assessed[assessed.length - 1]! + 0.9 - ctx.currentTime) * 1000);
      assertAlive(token);
      tapSessionRef.current = null;
      setTapRunning(false);
      const paired = pairHits(assessed, tapsRef.current, { latencySec: 0.2, windowSec: 0.4 });
      const valuesMs = paired.offsetsMs.filter((v): v is number => v !== null).map((v) => v + 200);
      if (valuesMs.length < 6) {
        setCalibStatus('fail');
        setCalibDetail(`只跟上 ${valuesMs.length}/8 拍，至少要 6 次。听着节拍声再试一次。`);
        return;
      }
      const latencyMs = median(valuesMs);
      if (latencyMs === null || latencyMs < 0) {
        setCalibStatus('fail');
        setCalibDetail('点按中位数小于 0，可能是点早了或没对上节拍，请重试一次。');
        return;
      }
      const record: LatencyRecord = {
        latencyMs,
        spreadMs: mad(valuesMs) ?? 0,
        count: valuesMs.length,
        method: 'TAP',
        capture: null,
        sampleRate: ctx.sampleRate,
        measuredAt: new Date().toISOString(),
      };
      const ok = saveLatency(
        latencyStore(),
        deviceKey(window.navigator.userAgent),
        'BLUETOOTH',
        record,
      );
      if (!ok) {
        setCalibStatus('fail');
        setCalibDetail(`测到了约 ${fmtMs(latencyMs)} 毫秒，但存不进本机存储（可能开了隐私模式）。`);
        return;
      }
      setSavedEpoch((v) => v + 1);
      setCalibStatus('pass');
      setCalibDetail(
        `校准好：输出延迟约 ${fmtMs(latencyMs)} 毫秒（跟上 ${valuesMs.length}/8 拍，前后波动 ${fmtMs(record.spreadMs)} 毫秒）。已存本机。蓝牙耳机延迟大，评测和跟录建议换有线耳机。`,
      );
    } finally {
      tapSessionRef.current = null;
      setTapRunning(false);
      ctxsRef.current.delete(ctx);
      void ctx.close().catch(() => undefined);
    }
  };

  const onTap = (event: ReactPointerEvent) => {
    const session = tapSessionRef.current;
    if (!session) return;
    const tappedAt = tapTimestampSec(event.timeStamp, session.ctx.currentTime, performance.now());
    tapsRef.current.push(tappedAt);
    const counted = tapsRef.current.filter(
      (t) => t >= session.first - 0.2 && t <= session.last + 0.4,
    ).length;
    setTapCount(Math.min(8, counted));
  };

  const runLoopback = async () => {
    if (route === 'BLUETOOTH') {
      setLoopStatus('unsupported');
      setLoopDetail('蓝牙耳机声音不走手机外放，麦克风收不到回声，回环自测做不了。');
      return;
    }
    const record = saved;
    if (!record || record.method !== 'ECHO') {
      setLoopDetail('先在第 3 步完成外放或有线耳机校准（回声法），再跑回环自测。');
      return;
    }
    const token = runTokenRef.current;
    setLoopRunning(true);
    setLoopStatus('running');
    setLoopDetail('正在回放 8 声并回收音…同样保持安静、手机放稳。');
    try {
      const run = await runEcho(token);
      assertAlive(token);
      const paired = pairHits(run.clicks, run.onsetsAbs, {
        latencySec: record.latencyMs / 1000,
        windowSec: 0.3,
      });
      const grade = gradeLoopback(paired.offsetsMs);
      if (record.capture !== run.mode || record.sampleRate !== run.sampleRate) {
        clearLatency(latencyStore(), deviceKey(navigator.userAgent), route);
        setSavedEpoch((n) => n + 1);
        setLoopStatus('fail');
        setLoopDetail('本机收音方式或采样率已变化，请回到第 3 步重新校准。');
        return;
      }
      if (
        !saveLatency(latencyStore(), deviceKey(navigator.userAgent), route, {
          ...record,
          loopback: grade.grade,
        })
      ) {
        setLoopStatus('fail');
        setLoopDetail('回环结果无法保存在本机。请检查浏览器存储权限。');
        return;
      }
      setSavedEpoch((n) => n + 1);
      const values = paired.offsetsMs.filter((v): v is number => v !== null);
      const text = `${meanSdText(values)}，命中 ${grade.hits}/8`;
      if (grade.grade === 'GOOD') {
        setLoopStatus('pass');
        setLoopDetail(`本机评测精度：好。${text}。`);
      } else if (grade.grade === 'FAIR') {
        setLoopStatus('fair');
        setLoopDetail(`本机评测精度：一般。${text}。本机暂时只开放静音拍。`);
      } else {
        setLoopStatus('fail');
        setLoopDetail(`本机评测精度：不建议评测。${text}。换个安静环境或有线耳机再测一次。`);
      }
    } catch {
      if (token !== runTokenRef.current) return;
      setLoopStatus('fail');
      setLoopDetail('回环自测没跑完，可能是没拿到麦克风权限。允许权限后再试。');
    } finally {
      if (token === runTokenRef.current) setLoopRunning(false);
    }
  };

  const clearSaved = () => {
    clearLatency(latencyStore(), deviceKey(window.navigator.userAgent), route);
    setSavedEpoch((v) => v + 1);
    setCalibStatus('idle');
    setCalibDetail('还没测。选好输出方式，点开始校准。');
  };

  const selectRoute = (value: OutputRoute) => {
    setRoute(value);
    setCalibStatus('idle');
    setCalibDetail('还没测。选好输出方式，点开始校准。');
    setLoopStatus(value === 'BLUETOOTH' ? 'unsupported' : 'idle');
    setLoopDetail('先在第 3 步完成外放或有线耳机校准，再跑回环自测。');
  };

  const calibDisplayStatus: Status = calibStatus === 'idle' && saved ? 'pass' : calibStatus;
  const calibDisplayDetail =
    calibStatus === 'idle' && saved
      ? `已存本机：往返延迟约 ${fmtMs(saved.latencyMs)} 毫秒（${saved.method === 'ECHO' ? '回声' : '跟拍点按'}，${saved.count} 次，前后波动 ${fmtMs(saved.spreadMs)} 毫秒）。不满意可以重新校准。`
      : calibDetail;

  const loopDisplayStatus: Status =
    route === 'BLUETOOTH' ? 'unsupported' : loopStatus === 'unsupported' ? 'idle' : loopStatus;
  const loopDisplayDetail =
    route === 'BLUETOOTH'
      ? '蓝牙耳机声音不走手机外放，麦克风收不到回声，回环自测做不了。'
      : loopStatus === 'unsupported'
        ? '先在第 3 步完成外放或有线耳机校准，再跑回环自测。'
        : loopDetail;

  const buildCopyText = () => {
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    const lines = [
      `设备自检结果（${new Date().toLocaleString('zh-CN')}）`,
      `UA：${ua}`,
      `采样率：${saved?.sampleRate ?? caps?.sampleRate ?? '未知'} Hz`,
      `1 能力检测：${STATUS_LABEL[capsStatus]} — ${capsDetail}`,
      caps
        ? `  HTTPS ${caps.isSecureContext ? '可用' : '不可用（要用 HTTPS 打开）'}；麦克风接口 ${caps.getUserMedia ? '可用' : '不可用'}；MediaRecorder ${caps.mediaRecorder ? '可用' : '不可用'}；AudioContext ${caps.audioContext ? '可用' : '不可用'}；AudioWorklet ${caps.audioWorklet ? '可用' : '不可用'}；WebGL ${caps.webgl ? '可用' : '不可用'}${`；录音格式 ${MEDIA_RECORDER_TYPES.map((type) => `${type} ${caps.mediaRecorderTypes[type] ? '可录' : '不可录'}`).join('，')}`}${caps.baseLatency !== null && caps.baseLatency !== undefined ? `；baseLatency ${caps.baseLatency} s` : ''}${caps.outputLatency !== null && caps.outputLatency !== undefined ? `；outputLatency ${caps.outputLatency} s` : ''}`
        : '  （还没检测完）',
      `2 摄像头与麦克风：${STATUS_LABEL[mediaStatus]} — ${camDetail} ${micDetail}`,
      `3 延迟校准（${ROUTE_LABEL[route]}）：${STATUS_LABEL[calibDisplayStatus]} — ${calibDisplayDetail}`,
      saved
        ? `  已存本机延迟 ${fmtMs(saved.latencyMs)} ms，离散 ${fmtMs(saved.spreadMs)} ms，${saved.count} 次，方式 ${saved.method}，收音 ${saved.capture ?? '无'}，采样率 ${saved.sampleRate} Hz，测于 ${saved.measuredAt}`
        : '  （本机还没有存过校准值）',
      `4 回环自测：${STATUS_LABEL[loopDisplayStatus]} — ${loopDisplayDetail}`,
    ];
    return lines.join('\n');
  };

  const copyResult = async () => {
    const text = buildCopyText();
    setCopyMsg('');
    setCopyFallback(null);
    try {
      if (!navigator.clipboard?.writeText) throw new Error('no-clipboard');
      await navigator.clipboard.writeText(text);
      setCopyMsg('已复制，去填摸底表吧。');
    } catch {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      let ok = false;
      try {
        ok = document.execCommand('copy');
      } catch {
        // 复制失败时下面原样显示文字
      }
      area.remove();
      if (ok) setCopyMsg('已复制，去填摸底表吧。');
      else {
        setCopyFallback(text);
        setCopyMsg('这里不允许直接复制，下面的文字长按就能选中复制。');
      }
    }
  };

  const overview: { label: string; status: Status }[] = [
    { label: '能力', status: capsStatus },
    { label: '摄像麦克', status: mediaStatus },
    { label: '校准', status: calibDisplayStatus },
    { label: '回环', status: loopDisplayStatus },
  ];

  return (
    <main>
      <AppBar title="设备自检" back="/" />
      <div className="space-y-4 px-4 py-4">
        <p className="text-sm leading-relaxed">
          跟练、评测和云合奏录音之前，先在这里看看这台手机的摄像头、麦克风和声音延迟行不行，顺便把本机延迟校准好。
        </p>
        <p className="rounded-[3px] bg-surface px-3 py-2.5 text-xs leading-relaxed text-muted">
          <ShieldCheck aria-hidden="true" className="mr-1 inline size-4 text-navy" />
          隐私：画面和声音只在本机分析、不上传；校准出的延迟只存这台手机的浏览器里。
        </p>

        <div className="flex flex-wrap gap-4" aria-label="四步进度">
          {overview.map((step, index) => (
            <span key={step.label} className="flex items-center gap-1.5 text-xs text-muted">
              <span
                className="size-2.5 rounded-full"
                style={{ backgroundColor: STATUS_VAR[step.status] }}
              />
              <span className="font-num">{index + 1}</span> {step.label}
            </span>
          ))}
        </div>

        <StepCard
          no={1}
          title="能力检测"
          desc="看看浏览器肯不肯给摄像头、麦克风和录音，4 种录音格式分别行不行。"
          status={capsStatus}
        >
          <p
            className={clsx(
              'mt-2 text-xs leading-relaxed',
              capsStatus === 'fail' ? 'text-zhu' : 'text-muted',
            )}
          >
            {capsDetail}
          </p>
          {caps && (
            <ul className="mt-2 space-y-1 text-xs text-muted">
              <li>安全连接（HTTPS 或本机）：{formatSecureContext(caps.isSecureContext)}</li>
              <li>麦克风/摄像头接口：{caps.getUserMedia ? '可用' : '不可用'}</li>
              <li>
                录音格式：
                {MEDIA_RECORDER_TYPES.map(
                  (type) =>
                    `${MEDIA_RECORDER_LABELS[type]} ${caps.mediaRecorderTypes[type] ? '可录' : '不可录'}`,
                ).join(' · ')}
              </li>
              <li>
                声音播放：{caps.audioContext ? '可用' : '不可用'}
                {caps.audioWorklet
                  ? '；收音：可用，精度较高'
                  : '；收音：精度普通（校准会退回普通收音）'}
              </li>
              <li>WebGL：{caps.webgl ? '可用' : '不可用'}</li>
              {(caps.baseLatency !== null ||
                caps.outputLatency !== null ||
                caps.sampleRate !== null) && (
                <li>
                  系统延迟读数：基础延迟 {formatLatencyMs(caps.baseLatency)} · 输出延迟{' '}
                  {formatLatencyMs(caps.outputLatency)} · 采样率 {formatSampleRate(caps.sampleRate)}
                </li>
              )}
            </ul>
          )}
        </StepCard>

        <StepCard
          no={2}
          title="摄像头与麦克风"
          desc="摄像头要登录并同意说明（和课时页跟练同一套规则）；麦克风只在你点击测试并允许使用后开启，声音仅在本机分析。"
          status={mediaStatus}
        >
          <div className="mt-3 space-y-3">
            {!me ? (
              <p className="rounded-[3px] bg-surface px-3 py-2.5 text-xs text-muted">
                摄像头测试要先登录。麦克风下面的测试不用登录，现在就能测。
              </p>
            ) : consents.isPending ? (
              <p className="text-xs text-muted">正在读取摄像头同意状态…</p>
            ) : camConsent ? (
              <div className="rounded-[3px] bg-surface px-3 py-2.5 text-xs">
                <p className="flex items-center gap-1.5 font-semibold text-navy">
                  <ShieldCheck aria-hidden="true" className="size-4" />
                  摄像头隐私与知情同意（v{camConsent.noticeVersion}）
                </p>
                <p className="mt-1 leading-relaxed text-muted">{camConsent.notice}</p>
                {camBlockedMinor ? (
                  <div className="mt-1.5 space-y-2">
                    <p className="font-semibold text-zhu">
                      未成年账号需要先由家长同意摄像头授权，方可进行本机检测。
                    </p>
                    {pendingCamReq ? (
                      <p className="text-muted">已向家长发出授权申请，请家长在“我的孩子”中同意。</p>
                    ) : approvedGuardian ? (
                      <button
                        type="button"
                        disabled={askGuardian.isPending}
                        onClick={() =>
                          askGuardian.mutate({ guardianUserId: approvedGuardian.guardianUserId })
                        }
                        className="btn btn-navy btn-sm"
                      >
                        {askGuardian.isPending ? '发送申请中…' : '向家长申请开启摄像头授权'}
                      </button>
                    ) : (
                      <p className="text-muted">请先在“我的”页面邀请家长绑定后再申请授权。</p>
                    )}
                  </div>
                ) : !camConsent.enabled ? (
                  <p className="mt-1.5 text-muted">当前站点/乐团策略暂未开放摄像头检测授权。</p>
                ) : (
                  <div className="mt-2">
                    <button
                      type="button"
                      disabled={updateConsent.isPending}
                      onClick={() =>
                        updateConsent.mutate({
                          accepted: !camConsent.accepted,
                          version: camConsent.version,
                        })
                      }
                      className={clsx('btn btn-sm', camConsent.accepted ? 'btn-ghost' : 'btn-navy')}
                    >
                      {camConsent.accepted
                        ? '已同意本机摄像头检测（点此撤回）'
                        : '阅读并同意开启本机摄像头检测'}
                    </button>
                  </div>
                )}
                {(updateConsent.isError || askGuardian.isError) && (
                  <p className="mt-1.5 text-zhu">
                    {errorText(updateConsent.error ?? askGuardian.error)}
                  </p>
                )}
              </div>
            ) : (
              <p className="text-xs text-muted">没有读到摄像头同意状态，暂时不能测摄像头。</p>
            )}

            <video
              ref={videoRef}
              muted
              playsInline
              className={clsx(
                'w-full max-w-xs rounded-[3px] border border-line bg-black [-scale-x-100]',
                !camActive && 'hidden',
              )}
            />

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!me || (!camActive && (!canRunCamera || !caps?.getUserMedia))}
                onClick={camActive ? stopCamera : () => void startCamera()}
                className="btn btn-navy btn-sm disabled:opacity-50"
              >
                <Camera aria-hidden="true" className="size-4" />
                {camActive ? '停止摄像头' : '测试摄像头'}
              </button>
              <button
                type="button"
                disabled={calibRunning || loopRunning || !caps?.getUserMedia || !caps?.audioContext}
                onClick={micActive ? stopMic : () => void startMic()}
                className="btn btn-ghost btn-sm disabled:opacity-50"
              >
                <Mic aria-hidden="true" className="size-4" />
                {micActive ? '停止麦克风' : '测试麦克风'}
              </button>
            </div>
            <p className="text-xs leading-relaxed text-muted">{camDetail}</p>
            <div>
              <div className="h-2.5 w-full overflow-hidden rounded-[2px] bg-surface">
                <div
                  className="h-full bg-lv transition-[width] duration-75"
                  style={{ width: `${Math.round(micLevel * 100)}%` }}
                />
              </div>
              <p className="mt-1 text-xs leading-relaxed text-muted">{micDetail}</p>
            </div>
          </div>
        </StepCard>

        <StepCard
          no={3}
          title="延迟校准"
          desc="测手机从发声到录到回声的往返时间，存本机供评测扣偏差。外放和有线用回声法，蓝牙改跟拍点按。"
          status={calibDisplayStatus}
        >
          <div className="mt-3 space-y-3">
            <div className="flex flex-wrap gap-2" role="group" aria-label="输出方式">
              {(Object.keys(ROUTE_LABEL) as OutputRoute[]).map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={route === value}
                  disabled={calibRunning || loopRunning}
                  onClick={() => selectRoute(value)}
                  className={clsx('btn btn-sm', route === value ? 'btn-navy' : 'btn-ghost')}
                >
                  {ROUTE_LABEL[value]}
                </button>
              ))}
            </div>
            {route === 'WIRED' && (
              <p className="text-xs text-muted">把耳塞贴近麦克风，声音被录到才测得准。</p>
            )}
            {route === 'BLUETOOTH' && (
              <p className="text-xs text-muted">
                蓝牙耳机延迟大，评测和跟录建议换有线耳机。跟着节拍声点屏幕，不用看闪烁。
              </p>
            )}
            {route === 'SPEAKER' && (
              <p className="text-xs text-muted">把手机放稳在桌面上，麦克风别挡住，周围安静一点。</p>
            )}
            {saved && (
              <p className="rounded-[3px] bg-surface px-3 py-2 text-xs text-muted">
                已存本机（{ROUTE_LABEL[route]}）：约 {fmtMs(saved.latencyMs)} 毫秒，前后波动{' '}
                {fmtMs(saved.spreadMs)} 毫秒，{saved.count} 次。
              </p>
            )}

            {tapRunning && (
              <button
                type="button"
                onPointerDown={onTap}
                className="w-full touch-none rounded-[3px] border-2 border-navy bg-surface px-4 py-8 text-center text-sm font-semibold text-navy select-none"
              >
                跟着响起的节拍声点这里 · 已点 {tapCount}/8
              </button>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={
                  calibRunning ||
                  loopRunning ||
                  micActive ||
                  !caps?.audioContext ||
                  !caps?.getUserMedia
                }
                onClick={() => void runCalibration()}
                className="btn btn-navy btn-sm disabled:opacity-50"
              >
                {calibRunning ? '校准中，听着响声…' : saved ? '重新校准' : '开始校准'}
              </button>
              {saved && !calibRunning && !loopRunning && (
                <button type="button" onClick={clearSaved} className="btn btn-ghost btn-sm">
                  清掉本机存值
                </button>
              )}
            </div>
            <p
              className={clsx(
                'text-xs leading-relaxed',
                calibDisplayStatus === 'fail' ? 'text-zhu' : 'text-muted',
              )}
            >
              {calibDisplayDetail}
            </p>
          </div>
        </StepCard>

        <StepCard
          no={4}
          title="回环自测"
          desc="校准后同一台手机再放 8 声、自己录回声，扣掉校准值看还偏多少，估本机评测精度。"
          status={loopDisplayStatus}
        >
          <div className="mt-3 space-y-2">
            <button
              type="button"
              disabled={
                loopRunning ||
                route === 'BLUETOOTH' ||
                !saved ||
                calibRunning ||
                micActive ||
                saved.method !== 'ECHO' ||
                !caps?.audioContext ||
                !caps?.getUserMedia
              }
              onClick={() => void runLoopback()}
              className="btn btn-navy btn-sm disabled:opacity-50"
            >
              {loopRunning ? '回环自测中…' : '开始回环自测'}
            </button>
            <p
              className={clsx(
                'text-xs leading-relaxed',
                loopDisplayStatus === 'fail' ? 'text-zhu' : 'text-muted',
              )}
            >
              {loopDisplayDetail}
            </p>
          </div>
        </StepCard>

        <div className="space-y-2 pb-2">
          <button type="button" onClick={() => void copyResult()} className="btn btn-ghost btn-sm">
            <Copy aria-hidden="true" className="size-4" />
            复制自检结果
          </button>
          {copyMsg && (
            <p className="flex items-center gap-1 text-xs text-lv-deep">
              <CheckCircle2 aria-hidden="true" className="size-4" />
              {copyMsg}
            </p>
          )}
          {copyFallback && (
            <textarea
              readOnly
              value={copyFallback}
              rows={8}
              className="block w-full rounded-[3px] border border-line bg-white px-3 py-2 text-xs"
            />
          )}
        </div>
      </div>
    </main>
  );
}
