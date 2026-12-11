import { describe, expect, it } from 'vitest';
import { detectCapabilities, type CapsEnv } from './device-caps';

function fakeCtxCtor(values: { baseLatency?: number | null; outputLatency?: number | null }) {
  return class {
    baseLatency = values.baseLatency ?? null;
    outputLatency = values.outputLatency ?? null;
    sampleRate = 48000;
    closed = false;
    async close() {
      this.closed = true;
    }
  } as unknown as NonNullable<CapsEnv['AudioContext']>;
}

describe('detectCapabilities', () => {
  it('非 HTTPS 时明确给出 isSecureContext=false', () => {
    const caps = detectCapabilities({ isSecureContext: false });
    expect(caps.isSecureContext).toBe(false);
    expect(caps.getUserMedia).toBe(false);
  });

  it('缺 MediaRecorder 时四种类型都为不支持', () => {
    const caps = detectCapabilities({ isSecureContext: true });
    expect(caps.mediaRecorder).toBe(false);
    expect(Object.values(caps.mediaRecorderTypes)).toEqual([false, false, false, false]);
  });

  it('isTypeSupported 结果按类型透传', () => {
    const caps = detectCapabilities({
      isSecureContext: true,
      MediaRecorder: {
        isTypeSupported: (type: string) => type.includes('mp4'),
      },
    });
    expect(caps.mediaRecorder).toBe(true);
    expect(caps.mediaRecorderTypes['audio/webm;codecs=opus']).toBe(false);
    expect(caps.mediaRecorderTypes['audio/mp4']).toBe(true);
    expect(caps.mediaRecorderTypes['video/webm']).toBe(false);
    expect(caps.mediaRecorderTypes['video/mp4']).toBe(true);
  });

  it('拿到 AudioContext 实例时带出延迟数值与 WebGL', () => {
    const caps = detectCapabilities({
      isSecureContext: true,
      navigator: { mediaDevices: { getUserMedia: () => undefined } },
      AudioContext: fakeCtxCtor({ baseLatency: 0.003, outputLatency: 0.01 }),
      AudioWorkletNode: function () {},
      document: {
        createElement: () => ({ getContext: () => ({}) }),
      },
    });
    expect(caps.getUserMedia).toBe(true);
    expect(caps.audioContext).toBe(true);
    expect(caps.audioWorklet).toBe(true);
    expect(caps.webgl).toBe(true);
    expect(caps.baseLatency).toBe(0.003);
    expect(caps.outputLatency).toBe(0.01);
    expect(caps.sampleRate).toBe(48000);
  });

  it('无 WebGL 与无 AudioWorklet 时如实为 false', () => {
    const caps = detectCapabilities({
      isSecureContext: true,
      document: { createElement: () => ({ getContext: () => null }) },
    });
    expect(caps.webgl).toBe(false);
    expect(caps.audioWorklet).toBe(false);
    expect(caps.baseLatency).toBeNull();
  });
});
