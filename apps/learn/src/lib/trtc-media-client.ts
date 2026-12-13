import type { LiveMediaClient, MediaEvents, RemoteVideo } from './live-media';

/** Official v5 SDK: loaded only after the user requests a media connection. */
export async function loadTrtcMediaClient(): Promise<LiveMediaClient> {
  if (typeof window === 'undefined' || !window.isSecureContext || !window.RTCPeerConnection)
    throw new Error('当前浏览器不支持安全音视频连接。');
  const { default: TRTC } = await import('trtc-sdk-v5');
  // Do not expose short-lived credentials through SDK console/upload diagnostics.
  TRTC.setLogLevel(5, false);
  const trtc = TRTC.create();
  const videoOptions = (video: RemoteVideo) => ({
    userId: video.userId,
    streamType:
      video.streamType === 'main' ? TRTC.TYPE.STREAM_TYPE_MAIN : TRTC.TYPE.STREAM_TYPE_SUB,
  });
  return {
    enter: async (ticket) => {
      if (
        ticket.provider !== 'TRTC' ||
        !ticket.userSig ||
        !ticket.roomId ||
        !ticket.sdkAppId ||
        !ticket.privateMapKey
      )
        throw new Error('缺少音视频入场凭据。');
      await trtc.enterRoom({
        sdkAppId: Number(ticket.sdkAppId),
        userId: ticket.userId,
        userSig: ticket.userSig,
        strRoomId: ticket.roomId,
        privateMapKey: ticket.privateMapKey,
        scene: TRTC.TYPE.SCENE_LIVE,
        role: ticket.role === 'VIEWER' ? TRTC.TYPE.ROLE_AUDIENCE : TRTC.TYPE.ROLE_ANCHOR,
        enableAutoPlayDialog: false,
      });
    },
    subscribe: (events: MediaEvents) => {
      const autoplay = ({ resume }: { resume: () => Promise<void> }) => events.autoplay(resume);
      trtc.on(TRTC.EVENT.REMOTE_VIDEO_AVAILABLE, events.available);
      trtc.on(TRTC.EVENT.REMOTE_VIDEO_UNAVAILABLE, events.unavailable);
      trtc.on(TRTC.EVENT.ERROR, events.fatal);
      trtc.on(TRTC.EVENT.KICKED_OUT, events.fatal);
      trtc.on(TRTC.EVENT.AUTOPLAY_FAILED, autoplay);
      return () => {
        trtc.off(TRTC.EVENT.REMOTE_VIDEO_AVAILABLE, events.available);
        trtc.off(TRTC.EVENT.REMOTE_VIDEO_UNAVAILABLE, events.unavailable);
        trtc.off(TRTC.EVENT.ERROR, events.fatal);
        trtc.off(TRTC.EVENT.KICKED_OUT, events.fatal);
        trtc.off(TRTC.EVENT.AUTOPLAY_FAILED, autoplay);
      };
    },
    startAudio: () => trtc.startLocalAudio(),
    stopAudio: () => trtc.stopLocalAudio(),
    startVideo: (view) => trtc.startLocalVideo({ view }),
    stopVideo: () => trtc.stopLocalVideo(),
    startRemote: (video, view) => trtc.startRemoteVideo({ ...videoOptions(video), view }),
    stopRemote: (video) => trtc.stopRemoteVideo(videoOptions(video)),
    releaseTracks: (kind) => {
      try {
        if (kind !== 'video') trtc.getAudioTrack()?.stop();
      } finally {
        if (kind !== 'audio') trtc.getVideoTrack()?.stop();
      }
    },
    exit: () => trtc.exitRoom(),
    destroy: () => trtc.destroy(),
  };
}
