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
