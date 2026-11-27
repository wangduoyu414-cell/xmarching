'use client';

import { useSyncExternalStore } from 'react';

/**
 * “现场声”：浏览器合成的鼓点、铜管和旗声，不另找音频素材（docs/04 §3.4）。
 * 默认关闭，只在用户打开后、点击操作时出声；开关状态在页面间共享，刷新后恢复关闭。
 */
let enabled = false;
const listeners = new Set<() => void>();
let context: AudioContext | null = null;
let noise: AudioBuffer | null = null;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setSoundEnabled(value: boolean) {
  enabled = value;
  listeners.forEach((listener) => listener());
  if (value) play('hit');
}

export function useSoundSupported() {
  return useSyncExternalStore(
    subscribe,
    () => typeof AudioContext !== 'undefined',
    () => false,
  );
}

export function useSoundEnabled(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => enabled,
    () => false,
  );
}

function audio(): AudioContext {
  context ??= new AudioContext();
  if (context.state === 'suspended') void context.resume();
  return context;
}

function noiseBuffer(c: AudioContext): AudioBuffer {
  if (noise) return noise;
  noise = c.createBuffer(1, Math.floor(c.sampleRate * 0.6), c.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return noise;
}

function envelope(c: AudioContext, at: number, peak: number, length: number): GainNode {
  const gain = c.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(peak, at + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  gain.connect(c.destination);
  return gain;
}

function snare(c: AudioContext, at: number, volume = 0.45) {
  const source = c.createBufferSource();
  source.buffer = noiseBuffer(c);
  const filter = c.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 1800;
  filter.Q.value = 0.8;
  source.connect(filter).connect(envelope(c, at, volume, 0.17));
  source.start(at);
  source.stop(at + 0.2);
  const body = c.createOscillator();
  body.type = 'triangle';
  body.frequency.setValueAtTime(200, at);
  body.frequency.exponentialRampToValueAtTime(140, at + 0.08);
  body.connect(envelope(c, at, volume * 0.6, 0.09));
  body.start(at);
  body.stop(at + 0.1);
}

function bass(c: AudioContext, at: number, volume = 0.9) {
  const osc = c.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(95, at);
  osc.frequency.exponentialRampToValueAtTime(45, at + 0.3);
  osc.connect(envelope(c, at, volume, 0.4));
  osc.start(at);
  osc.stop(at + 0.45);
}

function chord(c: AudioContext, at: number) {
  const filter = c.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(500, at);
  filter.frequency.linearRampToValueAtTime(2000, at + 0.2);
  const gain = c.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(0.08, at + 0.08);
  gain.gain.setValueAtTime(0.08, at + 0.7);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 1.2);
  filter.connect(gain).connect(c.destination);
  // 降 B 大三和弦，管乐团最常见的调
  for (const hz of [233.08, 293.66, 349.23, 466.16]) {
    const osc = c.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = hz;
    osc.detune.value = Math.random() * 8 - 4;
    osc.connect(filter);
    osc.start(at);
    osc.stop(at + 1.3);
  }
}

function whoosh(c: AudioContext, at: number) {
  const source = c.createBufferSource();
  source.buffer = noiseBuffer(c);
  const filter = c.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = 1.5;
  filter.frequency.setValueAtTime(300, at);
  filter.frequency.exponentialRampToValueAtTime(2600, at + 0.55);
  source.connect(filter).connect(envelope(c, at, 0.35, 0.6));
  source.start(at);
  source.stop(at + 0.6);
}

export type Cue = 'hit' | 'drums' | 'brass' | 'guard' | 'full' | 'step';

/** 按场景出声；开关关着时什么都不做 */
export function play(cue: Cue) {
  if (!enabled || typeof window === 'undefined' || !('AudioContext' in window)) return;
  const c = audio();
  const at = c.currentTime + 0.02;
  switch (cue) {
    case 'hit':
      snare(c, at, 0.35);
      break;
    case 'drums':
      for (let i = 0; i < 8; i++) snare(c, at + i * 0.125, i % 4 === 0 ? 0.5 : 0.25);
      break;
    case 'brass':
      chord(c, at);
      break;
    case 'guard':
      whoosh(c, at);
      break;
    case 'full':
      bass(c, at);
      snare(c, at + 0.25, 0.35);
      break;
    case 'step':
      bass(c, at);
      for (let i = 1; i < 4; i++) snare(c, at + i * 0.25, 0.3);
      break;
  }
}
