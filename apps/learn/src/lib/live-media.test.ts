import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LiveJoin } from './live';
import { LIVE_AV_ENABLED } from './live';
import {
  LiveMediaSession,
  usableMediaTicket,
  type LiveMediaClient,
  type MediaEvents,
  type MediaView,
} from './live-media';

const ticket = (patch: Partial<LiveJoin> = {}): LiveJoin => ({
  provider: 'TRTC',
  sessionId: 'lesson',
  sdkAppId: '1400000001',
  userId: 'member',
  roomId: 'lesson',
  userSig: 'fake-user-signature',
  privateMapKey: 'fake-room-permission',
  expiresAt: new Date(Date.now() + 300000).toISOString(),
  role: 'HOST',
  ...patch,
});
function fixture(input = ticket(), enabled = true) {
  let events!: MediaEvents;
  const unsubscribe = vi.fn();
  const client: LiveMediaClient = {
    enter: vi.fn(async () => {}),
    subscribe: vi.fn((value) => {
      events = value;
      return unsubscribe;
    }),
    startAudio: vi.fn(async () => {}),
    stopAudio: vi.fn(async () => {}),
    startVideo: vi.fn(async () => {}),
    stopVideo: vi.fn(async () => {}),
    startRemote: vi.fn(async () => {}),
    stopRemote: vi.fn(async () => {}),
    releaseTracks: vi.fn(),
    exit: vi.fn(async () => {}),
    destroy: vi.fn(),
  };
  const remove = vi.fn(),
    element = {} as HTMLElement;
  const view: MediaView = {
    state: vi.fn(),
    devices: vi.fn(),
    error: vi.fn(),
    autoplay: vi.fn(),
    remote: vi.fn(() => ({ element, remove })),
  };
  const load = vi.fn(async () => client);
  const session = new LiveMediaSession(input, enabled, load, view, true);
  return { session, client, load, view, events: () => events, remove, element, unsubscribe };
}
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
afterEach(() => vi.useRealTimers());

describe('E16 media lifecycle without SDK, room, device or network access', () => {
  it('default-off, MOCK, expired and incomplete credentials never load the SDK', async () => {
    expect(LIVE_AV_ENABLED).toBe(false);
    for (const [value, enabled] of [
      [ticket(), false],
      [ticket({ provider: 'MOCK' }), true],
      [ticket({ provider: 'OFF' }), true],
      [ticket({ roomId: undefined }), true],
      [ticket({ expiresAt: new Date(0).toISOString() }), true],
      [ticket({ privateMapKey: undefined }), true],
      [ticket({ sdkAppId: 'not-numeric' }), true],
    ] as const) {
      const f = fixture(value, enabled);
      await expect(f.session.connect()).rejects.toThrow();
      expect(f.load).not.toHaveBeenCalled();
    }
  });
  it('connecting does not capture local devices; viewer cannot publish even if client permission is mistakenly true', async () => {
    const f = fixture(ticket({ role: 'VIEWER' }));
    expect(f.load).not.toHaveBeenCalled();
    await f.session.connect();
    expect(f.client.enter).toHaveBeenCalledWith(
      expect.objectContaining({ roomId: 'lesson', privateMapKey: 'fake-room-permission' }),
    );
    await f.session.audio(true);
    await f.session.video(true, f.element);
    expect(f.client.startAudio).not.toHaveBeenCalled();
    expect(f.client.startVideo).not.toHaveBeenCalled();
    await f.session.dispose();
  });
  it('reports failed SDK entry without exposing credentials or starting any local media', async () => {
    const f = fixture();
    vi.mocked(f.client.enter).mockRejectedValue(new Error('secret-userSig'));
    await expect(f.session.connect()).rejects.toThrow('音视频连接失败');
    expect(f.view.state).toHaveBeenLastCalledWith('error');
    expect(f.view.state).not.toHaveBeenCalledWith('connected');
    expect(JSON.stringify(vi.mocked(f.view.error).mock.calls)).not.toContain('secret-userSig');
    expect(f.client.startAudio).not.toHaveBeenCalled();
    expect(f.client.startVideo).not.toHaveBeenCalled();
    await f.session.dispose();
    expect(f.client.destroy).toHaveBeenCalledTimes(1);
  });
  it('captures only explicit requests, stops on permission downgrade and does not automatically restart', async () => {
    const f = fixture();
    await f.session.connect();
    expect(f.client.startAudio).not.toHaveBeenCalled();
    await f.session.audio(true);
    await f.session.video(true, f.element);
    expect(f.view.devices).toHaveBeenLastCalledWith(true, true);
    f.session.setCanPublish(false);
    await f.session.audio(true);
    await f.session.video(true, f.element);
    expect(f.client.startAudio).toHaveBeenCalledTimes(1);
    expect(f.client.startVideo).toHaveBeenCalledTimes(1);
    expect(f.view.devices).toHaveBeenLastCalledWith(false, false);
    f.session.setCanPublish(true);
    expect(f.client.startAudio).toHaveBeenCalledTimes(1);
    await f.session.dispose();
  });
  it('handles capture rejection with a generic message and continues the read-only classroom connection', async () => {
    const f = fixture();
    vi.mocked(f.client.startAudio).mockRejectedValue(
      new Error('secret-userSig must not be displayed'),
    );
    await f.session.connect();
    await f.session.audio(true);
    expect(f.client.stopAudio).toHaveBeenCalled();
    expect(JSON.stringify(vi.mocked(f.view.error).mock.calls)).not.toContain('secret-userSig');
    expect(f.client.exit).not.toHaveBeenCalled();
    await f.session.dispose();
  });
  it('dispose during module loading never enters a room and destroys the delayed client once', async () => {
    const f = fixture(),
      loading = deferred();
    f.load.mockImplementation(async () => {
      await loading.promise;
      return f.client;
    });
    const connecting = f.session.connect();
    await Promise.resolve();
    const closing = f.session.dispose();
    loading.resolve();
    await connecting;
    await closing;
    await f.session.dispose();
    expect(f.client.enter).not.toHaveBeenCalled();
    expect(f.client.destroy).toHaveBeenCalledTimes(1);
  });
  it('dispose waits for pending permission/capture, stops tracks, exits and destroys even when stop fails', async () => {
    const f = fixture(),
      pending = deferred();
    vi.mocked(f.client.startVideo).mockImplementation(() => pending.promise);
    vi.mocked(f.client.stopVideo).mockRejectedValue(new Error('stop failed'));
    await f.session.connect();
    const capture = f.session.video(true, f.element);
    await Promise.resolve();
    const closing = f.session.dispose();
    expect(f.client.destroy).not.toHaveBeenCalled();
    pending.resolve();
    await capture;
    await closing;
    expect(f.client.releaseTracks).toHaveBeenCalled();
    expect(f.client.exit).toHaveBeenCalledTimes(1);
    expect(f.client.destroy).toHaveBeenCalledTimes(1);
    expect(f.unsubscribe).toHaveBeenCalledTimes(1);
    expect(f.view.devices).toHaveBeenLastCalledWith(false, false);
  });
  it('remote streams and autoplay callbacks are removed when kicked out', async () => {
    const f = fixture(),
      video = { userId: 'teacher', streamType: 'main' as const };
    await f.session.connect();
    f.events().available(video);
    await f.session.audio(false);
    expect(f.client.startRemote).toHaveBeenCalledWith(video, f.element);
    const resume = vi.fn(async () => {});
    f.events().autoplay(resume);
    expect(f.view.autoplay).toHaveBeenLastCalledWith(resume);
    f.events().fatal();
    await f.session.dispose();
    expect(f.remove).toHaveBeenCalled();
    expect(f.view.autoplay).toHaveBeenLastCalledWith(null);
    expect(f.client.destroy).toHaveBeenCalledTimes(1);
  });
  it('closes an already active microphone immediately despite a camera prompt, hung stop and hung exit', async () => {
    vi.useFakeTimers();
    const f = fixture(),
      pending = deferred();
    let microphoneLive = false,
      cameraLive = false;
    vi.mocked(f.client.startAudio).mockImplementation(async () => {
      microphoneLive = true;
    });
    vi.mocked(f.client.startVideo).mockImplementation(async () => {
      await pending.promise;
      cameraLive = true;
    });
    vi.mocked(f.client.releaseTracks).mockImplementation((kind) => {
      if (kind !== 'video') microphoneLive = false;
      if (kind !== 'audio') cameraLive = false;
    });
    vi.mocked(f.client.stopVideo).mockImplementation(() => new Promise(() => {}));
    vi.mocked(f.client.exit).mockImplementation(() => new Promise(() => {}));
    await f.session.connect();
    await f.session.audio(true);
    const capture = f.session.video(true, f.element);
    await Promise.resolve();
    expect(microphoneLive).toBe(true);
    const closed = f.session.dispose();
    expect(microphoneLive).toBe(false); // synchronous, before permission prompt resolves
    await vi.advanceTimersByTimeAsync(3001);
    await closed;
    expect(f.client.destroy).toHaveBeenCalledTimes(1);
    pending.resolve();
    await vi.advanceTimersByTimeAsync(1501);
    await capture;
    expect(cameraLive).toBe(false); // a late track is released again after destruction
    expect(f.view.devices).toHaveBeenLastCalledWith(false, false);
  });
  it('a remote subscription or camera prompt cannot delay stopping a microphone or losing publish permission', async () => {
    const f = fixture(),
      pending = deferred();
    let microphoneLive = false;
    vi.mocked(f.client.startAudio).mockImplementation(async () => {
      microphoneLive = true;
    });
    vi.mocked(f.client.startVideo).mockImplementation(() => pending.promise);
    vi.mocked(f.client.startRemote).mockImplementation(() => new Promise(() => {}));
    vi.mocked(f.client.releaseTracks).mockImplementation((kind) => {
      if (kind !== 'video') microphoneLive = false;
    });
    await f.session.connect();
    await f.session.audio(true);
    f.events().available({ userId: 'teacher', streamType: 'main' });
    const capture = f.session.video(true, f.element);
    await Promise.resolve();
    await f.session.audio(false);
    expect(microphoneLive).toBe(false);
    f.session.setCanPublish(false);
    expect(f.view.devices).toHaveBeenLastCalledWith(false, false);
    pending.resolve();
    await capture;
    await f.session.dispose();
    expect(f.client.destroy).toHaveBeenCalledTimes(1);
  });
  it('expires a connected ticket and releases media instead of rejoining automatically', async () => {
    vi.useFakeTimers();
    const f = fixture(ticket({ expiresAt: new Date(Date.now() + 1000).toISOString() }));
    await f.session.connect();
    await f.session.audio(true);
    await vi.advanceTimersByTimeAsync(1001);
    expect(f.client.exit).toHaveBeenCalledTimes(1);
    expect(f.client.destroy).toHaveBeenCalledTimes(1);
    expect(f.load).toHaveBeenCalledTimes(1);
    expect(usableMediaTicket(ticket({ expiresAt: 'invalid' }))).toBe(false);
  });
});
