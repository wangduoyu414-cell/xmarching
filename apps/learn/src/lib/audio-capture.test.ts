import { describe, expect, it } from 'vitest';
import { assembleChunks, scheduleClicks } from './audio-capture';

describe('assembleChunks', () => {
  it('乱序到达按帧号拼对', () => {
    const out = assembleChunks([
      { frame: 4, samples: [5, 6] },
      { frame: 0, samples: [1, 2] },
      { frame: 2, samples: [3, 4] },
    ]);
    expect([...out]).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('缺口补 0', () => {
    const out = assembleChunks([
      { frame: 0, samples: [1] },
      { frame: 3, samples: [4] },
    ]);
    expect([...out]).toEqual([1, 0, 0, 4]);
  });

  it('空输入得空数组，Float32Array 输入可拼', () => {
    expect(assembleChunks([])).toEqual(new Float32Array(0));
    const out = assembleChunks([{ frame: 2048, samples: new Float32Array([0.5, -0.5]) }]);
    expect([...out]).toEqual([0.5, -0.5]);
  });
});

describe('scheduleClicks', () => {
  it('做成 12ms 缓冲并逐声 start 到时间线', () => {
    const started: number[] = [];
    let bufferLength = 0;
    let peak = 0;
    const fakeCtx = {
      sampleRate: 48000,
      destination: {},
      createBuffer: (_channels: number, length: number) => {
        bufferLength = length;
        const data = new Float32Array(length);
        return {
          getChannelData: () => {
            for (let i = 0; i < length; i += 1) peak = Math.max(peak, Math.abs(Math.sin(i)));
            return data;
          },
        };
      },
      createGain: () => ({ gain: { value: 0 }, connect: () => undefined }),
      createBufferSource: () => ({
        buffer: null as unknown,
        connect: () => undefined,
        start: (t: number) => void started.push(t),
      }),
    };
    scheduleClicks(fakeCtx as unknown as AudioContext, [1.0, 1.6], 0.9);
    expect(bufferLength).toBe(Math.round(0.012 * 48000));
    expect(started).toEqual([1.0, 1.6]);
    expect(peak).toBeGreaterThan(0);
  });
});
