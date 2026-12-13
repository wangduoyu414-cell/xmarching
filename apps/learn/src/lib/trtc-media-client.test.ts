import { afterEach, expect, it, vi } from 'vitest';
import { loadTrtcMediaClient } from './trtc-media-client';
import type { LiveJoin } from './live';

const sdk = vi.hoisted(() => {
  const audioTrack = { stop: vi.fn() },
    videoTrack = { stop: vi.fn() };
  const client = {
    enterRoom: vi.fn(async () => {}),
    on: vi.fn(),
    off: vi.fn(),
    startLocalAudio: vi.fn(async () => {}),
    stopLocalAudio: vi.fn(async () => {}),
    startLocalVideo: vi.fn(async () => {}),
    stopLocalVideo: vi.fn(async () => {}),
    startRemoteVideo: vi.fn(async () => {}),
    stopRemoteVideo: vi.fn(async () => {}),
    getAudioTrack: vi.fn(() => audioTrack),
    getVideoTrack: vi.fn(() => videoTrack),
    exitRoom: vi.fn(async () => {}),
    destroy: vi.fn(),
  };
  return { client, audioTrack, videoTrack, create: vi.fn(() => client), setLogLevel: vi.fn() };
});
vi.mock('trtc-sdk-v5', () => ({
  default: {
    create: sdk.create,
    setLogLevel: sdk.setLogLevel,
    TYPE: {
      SCENE_LIVE: 'live',
      ROLE_AUDIENCE: 'audience',
      ROLE_ANCHOR: 'anchor',
      STREAM_TYPE_MAIN: 'main',
      STREAM_TYPE_SUB: 'sub',
    },
    EVENT: {
      REMOTE_VIDEO_AVAILABLE: 'available',
      REMOTE_VIDEO_UNAVAILABLE: 'unavailable',
      ERROR: 'error',
      KICKED_OUT: 'kicked',
      AUTOPLAY_FAILED: 'autoplay',
    },
  },
}));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('rejects unsupported/insecure environments without creating a client', async () => {
  vi.stubGlobal('window', { isSecureContext: false, RTCPeerConnection: function FakePeer() {} });
  await expect(loadTrtcMediaClient()).rejects.toThrow();
  expect(sdk.create).not.toHaveBeenCalled();
});

it('passes numeric app id, string room id and scoped key to official v5 live mode, without capture', async () => {
  vi.stubGlobal('window', { isSecureContext: true, RTCPeerConnection: function FakePeer() {} });
  const client = await loadTrtcMediaClient();
  const ticket = {
    provider: 'TRTC',
    sdkAppId: '1400000001',
    userId: 'user',
    userSig: 'fake-sig',
    privateMapKey: 'fake-map',
    roomId: 'string-room',
    role: 'VIEWER',
  } as LiveJoin;
  await expect(client.enter({ ...ticket, provider: 'OFF' })).rejects.toThrow();
  expect(sdk.client.enterRoom).not.toHaveBeenCalled();
  await client.enter(ticket);
  expect(sdk.client.enterRoom).toHaveBeenCalledWith({
    sdkAppId: 1400000001,
    userId: 'user',
    userSig: 'fake-sig',
    privateMapKey: 'fake-map',
    strRoomId: 'string-room',
    scene: 'live',
    role: 'audience',
    enableAutoPlayDialog: false,
  });
  await client.enter({ ...ticket, role: 'GUEST' });
  expect(sdk.client.enterRoom).toHaveBeenLastCalledWith(
    expect.objectContaining({ role: 'anchor' }),
  );
  expect(sdk.client.startLocalAudio).not.toHaveBeenCalled();
  expect(sdk.client.startLocalVideo).not.toHaveBeenCalled();
  expect(sdk.setLogLevel).toHaveBeenCalledWith(5, false);
});

it('removes the exact event handlers and releases both local tracks', async () => {
  vi.stubGlobal('window', { isSecureContext: true, RTCPeerConnection: function FakePeer() {} });
  const client = await loadTrtcMediaClient();
  const off = client.subscribe({
    available: vi.fn(),
    unavailable: vi.fn(),
    fatal: vi.fn(),
    autoplay: vi.fn(),
  });
  off();
  expect(sdk.client.off.mock.calls).toEqual(sdk.client.on.mock.calls);
  client.releaseTracks();
  expect(sdk.audioTrack.stop).toHaveBeenCalledTimes(1);
  expect(sdk.videoTrack.stop).toHaveBeenCalledTimes(1);
  await client.exit();
  client.destroy();
  expect(sdk.client.exitRoom).toHaveBeenCalledTimes(1);
  expect(sdk.client.destroy).toHaveBeenCalledTimes(1);
});
