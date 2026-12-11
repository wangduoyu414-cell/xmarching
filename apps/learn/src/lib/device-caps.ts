export const MEDIA_RECORDER_TYPES = [
  'audio/webm;codecs=opus',
  'audio/mp4',
  'video/webm',
  'video/mp4',
] as const;

type MediaRecorderLike = {
  isTypeSupported?: (type: string) => boolean;
};

type AudioContextLike = {
  baseLatency?: number | null;
  outputLatency?: number | null;
  sampleRate?: number;
  close?: () => Promise<void>;
};

export type AudioContextConstructor = new () => AudioContextLike & {
  prototype?: object;
};

/** 注入的 window 形状：只列检测用到的部分，方便单测。 */
export type CapsEnv = {
  isSecureContext?: boolean;
  navigator?: {
    userAgent?: string;
    mediaDevices?: { getUserMedia?: unknown } | null;
  } | null;
  MediaRecorder?: MediaRecorderLike;
  AudioContext?: AudioContextConstructor;
  webkitAudioContext?: AudioContextConstructor;
  AudioWorkletNode?: unknown;
  document?: {
    createElement: (tag: string) => {
      getContext?: (kind: string) => unknown;
    };
  };
};

export type DeviceCapabilities = {
  isSecureContext: boolean;
  getUserMedia: boolean;
  mediaRecorder: boolean;
  mediaRecorderTypes: Record<string, boolean>;
  audioContext: boolean;
  audioWorklet: boolean;
  webgl: boolean;
  baseLatency: number | null;
  outputLatency: number | null;
  sampleRate: number | null;
};

function finiteOrNull(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** 同步检测本机能力；能拿到 AudioContext 实例时顺手读 base/outputLatency（有值才带出）。 */
export function detectCapabilities(env: CapsEnv = {}): DeviceCapabilities {
  const audioCtor = env.AudioContext ?? env.webkitAudioContext;
  const mediaRecorderTypes: Record<string, boolean> = {};
  for (const type of MEDIA_RECORDER_TYPES) {
    try {
      mediaRecorderTypes[type] = Boolean(env.MediaRecorder?.isTypeSupported?.(type));
    } catch {
      mediaRecorderTypes[type] = false;
    }
  }

  let baseLatency: number | null = null;
  let outputLatency: number | null = null;
  let sampleRate: number | null = null;
  if (audioCtor) {
    try {
      const ctx = new audioCtor();
      baseLatency = finiteOrNull(ctx.baseLatency);
      outputLatency = finiteOrNull(ctx.outputLatency);
      sampleRate = finiteOrNull(ctx.sampleRate);
      void ctx.close?.();
    } catch {
      // 建不出来就当没有数值，能力结论仍按构造器是否存在给
    }
  }

  let webgl = false;
  try {
    const canvas = env.document?.createElement('canvas');
    webgl = Boolean(canvas?.getContext?.('webgl') ?? canvas?.getContext?.('webgl2'));
  } catch {
    // 保持 false
  }

  const audioWorklet =
    env.AudioWorkletNode !== undefined ||
    Boolean(audioCtor?.prototype && 'audioWorklet' in audioCtor.prototype);

  return {
    isSecureContext: env.isSecureContext === true,
    getUserMedia: typeof env.navigator?.mediaDevices?.getUserMedia === 'function',
    mediaRecorder: env.MediaRecorder !== undefined,
    mediaRecorderTypes,
    audioContext: audioCtor !== undefined,
    audioWorklet,
    webgl,
    baseLatency,
    outputLatency,
    sampleRate,
  };
}

/** 录音格式在页面上的人话名称；MIME 原文只出现在复制出的自检结果里。 */
export const MEDIA_RECORDER_LABELS: Record<(typeof MEDIA_RECORDER_TYPES)[number], string> = {
  'audio/webm;codecs=opus': '音频 WebM（Opus）',
  'audio/mp4': '音频 MP4',
  'video/webm': '视频 WebM',
  'video/mp4': '视频 MP4',
};

/** 秒转毫秒显示（保留 1 位小数）；浏览器没报（无值或 0）时直说。 */
export function formatLatencyMs(sec: number | null | undefined): string {
  if (typeof sec !== 'number' || !Number.isFinite(sec) || sec <= 0) return '浏览器没报';
  return `${(sec * 1000).toFixed(1)} 毫秒`;
}

/** 采样率按 kHz 显示；没报时直说。 */
export function formatSampleRate(hz: number | null | undefined): string {
  if (typeof hz !== 'number' || !Number.isFinite(hz) || hz <= 0) return '浏览器没报';
  const khz = hz / 1000;
  return `${Number.isInteger(khz) ? khz : khz.toFixed(1)} kHz`;
}

/** 安全上下文：HTTPS 或 localhost 等本机地址都算可用。 */
export function formatSecureContext(isSecureContext: boolean): string {
  return isSecureContext ? '可用' : '不可用（要用 HTTPS 打开）';
}

export type MediaKind = 'camera' | 'microphone';

const MEDIA_KIND_LABEL: Record<MediaKind, string> = {
  camera: '摄像头',
  microphone: '麦克风',
};

/**
 * 拿不到设备时的提示：权限被拒与没有设备分开说；其余错误保留原句。
 * 只看错误名并拼字符串，不碰 DOM，可单测。
 */
export function mediaPermissionHint(error: unknown, kind: MediaKind): string {
  const label = MEDIA_KIND_LABEL[kind];
  const name = error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError') {
    return `没拿到${label}权限。在浏览器或微信的设置里允许本网站使用${label}，再点一次测试。`;
  }
  if (name === 'NotFoundError') {
    return `没有找到可用${label}。请确认${label}已连接并在系统设置里启用，再点一次测试。`;
  }
  return `没拿到${label}权限，或者这台设备没有可用${label}。`;
}
