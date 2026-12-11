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

import {
  formatLatencyMs,
  formatSampleRate,
  formatSecureContext,
  MEDIA_RECORDER_LABELS,
  mediaPermissionHint,
} from './device-caps';

describe('页面显示格式化', () => {
  it('延迟秒转毫秒保留 1 位小数', () => {
    expect(formatLatencyMs(0.0053333333)).toBe('5.3 毫秒');
    expect(formatLatencyMs(0.01)).toBe('10.0 毫秒');
    expect(formatLatencyMs(0.0004)).toBe('0.4 毫秒');
  });

  it('延迟没报（无值、0、非数字）时直说', () => {
    expect(formatLatencyMs(null)).toBe('浏览器没报');
    expect(formatLatencyMs(undefined)).toBe('浏览器没报');
    expect(formatLatencyMs(0)).toBe('浏览器没报');
    expect(formatLatencyMs(Number.NaN)).toBe('浏览器没报');
  });

  it('采样率按 kHz 显示，没报时直说', () => {
    expect(formatSampleRate(48000)).toBe('48 kHz');
    expect(formatSampleRate(44100)).toBe('44.1 kHz');
    expect(formatSampleRate(null)).toBe('浏览器没报');
    expect(formatSampleRate(0)).toBe('浏览器没报');
  });

  it('安全连接可用与不可用分开说', () => {
    expect(formatSecureContext(true)).toBe('可用');
    expect(formatSecureContext(false)).toBe('不可用（要用 HTTPS 打开）');
  });

  it('录音格式的人话名称齐四种', () => {
    expect(MEDIA_RECORDER_LABELS).toEqual({
      'audio/webm;codecs=opus': '音频 WebM（Opus）',
      'audio/mp4': '音频 MP4',
      'video/webm': '视频 WebM',
      'video/mp4': '视频 MP4',
    });
  });

  it('权限被拒时提示去设置里允许', () => {
    const denied = new DOMException('denied', 'NotAllowedError');
    expect(mediaPermissionHint(denied, 'microphone')).toContain(
      '在浏览器或微信的设置里允许本网站使用麦克风，再点一次测试',
    );
    expect(mediaPermissionHint(denied, 'camera')).toContain('允许本网站使用摄像头');
  });

  it('没有设备时提示确认连接与启用', () => {
    const missing = new DOMException('missing', 'NotFoundError');
    expect(mediaPermissionHint(missing, 'camera')).toContain('没有找到可用摄像头');
    expect(mediaPermissionHint(missing, 'microphone')).toContain('没有找到可用麦克风');
    expect(mediaPermissionHint(missing, 'microphone')).not.toContain('设置里允许');
  });

  it('其他错误保留原句', () => {
    expect(mediaPermissionHint(new Error('busy'), 'microphone')).toBe(
      '没拿到麦克风权限，或者这台设备没有可用麦克风。',
    );
    expect(mediaPermissionHint(undefined, 'camera')).toBe(
      '没拿到摄像头权限，或者这台设备没有可用摄像头。',
    );
  });
});
