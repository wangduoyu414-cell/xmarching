export type CaptureChunk = {
  frame: number;
  samples: ArrayLike<number>;
};

export type CaptureMode = 'WORKLET' | 'SCRIPT';

export type CapturedAudio = {
  samples: Float32Array;
  startTime: number;
  sampleRate: number;
  mode: CaptureMode;
};

export type CaptureHandle = {
  stop: () => Promise<CapturedAudio>;
};

/** 按帧号拼成连续数组；块之间缺口补 0，乱序到达也能拼对。 */
export function assembleChunks(chunks: readonly CaptureChunk[]): Float32Array {
  if (chunks.length === 0) return new Float32Array(0);
  let minFrame = Infinity;
  let maxEnd = -Infinity;
  for (const chunk of chunks) {
    minFrame = Math.min(minFrame, chunk.frame);
    maxEnd = Math.max(maxEnd, chunk.frame + chunk.samples.length);
  }
  const out = new Float32Array(Math.max(0, maxEnd - minFrame));
  for (const chunk of chunks) {
    const offset = chunk.frame - minFrame;
    for (let i = 0; i < chunk.samples.length; i += 1) {
      out[offset + i] = chunk.samples[i] ?? 0;
    }
  }
  return out;
}

const CLICK_DURATION_SEC = 0.012;

/** 约 12 ms、2.4 kHz 正弦短音：0.5 ms 起音、约 4 ms 指数衰减；用 AudioBufferSourceNode 排进时间线。 */
export function scheduleClicks(ctx: AudioContext, times: readonly number[], gain = 0.9): void {
  if (times.length === 0) return;
  const sampleRate = ctx.sampleRate;
  const length = Math.max(1, Math.round(CLICK_DURATION_SEC * sampleRate));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    const t = i / sampleRate;
    const envelope = t < 0.0005 ? t / 0.0005 : Math.exp(-(t - 0.0005) / 0.004);
    data[i] = Math.sin(2 * Math.PI * 2400 * t) * envelope;
  }
  const gainNode = ctx.createGain();
  gainNode.gain.value = gain;
  gainNode.connect(ctx.destination);
  for (const time of times) {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(gainNode);
    source.start(time);
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

/**
 * 开始收音：优先 AudioWorklet（处理器见 public/worklets/capture-processor.js），
 * 失败退回 ScriptProcessorNode。两种都经 GainNode(0) 接到 destination，保证被拉动且不出声。
 * startTime 是第一帧对应的 AudioContext 时刻（秒）。
 */
export async function startCapture(ctx: AudioContext, stream: MediaStream): Promise<CaptureHandle> {
  const source = ctx.createMediaStreamSource(stream);
  const silent = ctx.createGain();
  silent.gain.value = 0;
  silent.connect(ctx.destination);

  if (ctx.audioWorklet) {
    try {
      await ctx.audioWorklet.addModule('/learn/worklets/capture-processor.js');
      const node = new AudioWorkletNode(ctx, 'xm-capture');
      const chunks: CaptureChunk[] = [];
      let resolveDone: (() => void) | null = null;
      const done = new Promise<void>((resolve) => {
        resolveDone = resolve;
      });
      node.port.onmessage = (event: MessageEvent) => {
        const data = event.data as
          { frame: number; samples: Float32Array } | { done: true } | undefined;
        if (!data) return;
        if ('done' in data) resolveDone?.();
        else chunks.push({ frame: data.frame, samples: data.samples });
      };
      const startTime = ctx.currentTime;
      source.connect(node);
      node.connect(silent);
      let stopped = false;
      return {
        stop: async () => {
          if (!stopped) {
            stopped = true;
            try {
              node.port.postMessage('stop');
            } catch {
              // 处理器已不在时直接收尾
            }
            await Promise.race([done, delay(500)]);
            node.port.onmessage = null;
          }
          try {
            node.disconnect();
            source.disconnect();
            silent.disconnect();
          } catch {
            // 已断开的节点重复断开无碍
          }
          return {
            samples: assembleChunks(chunks),
            startTime,
            sampleRate: ctx.sampleRate,
            mode: 'WORKLET' as const,
          };
        },
      };
    } catch {
      // 加载失败退回 ScriptProcessor，两条路共用同一条静音输出
    }
  }

  const bufferSize = 4096;
  const node = ctx.createScriptProcessor(bufferSize, 1, 1);
  const chunks: CaptureChunk[] = [];
  let startTime: number | null = null;
  let frameCursor = 0;
  node.onaudioprocess = (event: AudioProcessingEvent) => {
    const blockStart = event.playbackTime - bufferSize / ctx.sampleRate;
    if (startTime === null) startTime = blockStart;
    const input = event.inputBuffer.getChannelData(0);
    chunks.push({ frame: frameCursor, samples: input.slice() });
    frameCursor += input.length;
  };
  const scriptStartTime = ctx.currentTime;
  source.connect(node);
  node.connect(silent);
  let stopped = false;
  return {
    stop: async () => {
      if (!stopped) {
        stopped = true;
        node.onaudioprocess = null;
      }
      try {
        node.disconnect();
        source.disconnect();
        silent.disconnect();
      } catch {
        // 同上
      }
      return {
        samples: assembleChunks(chunks),
        startTime: startTime ?? scriptStartTime,
        sampleRate: ctx.sampleRate,
        mode: 'SCRIPT' as const,
      };
    },
  };
}
