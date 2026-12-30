import { pauseOutsideVideo, releaseMedia } from '@xmarching/community-ui/media';

export {
  hlsBuffer,
  observePlaybackArea,
  pauseOutsideVideo,
  releaseHlsWhenIdle,
  releaseMedia,
  suspendPrefetch,
  videoCanStayActive,
} from '@xmarching/community-ui/media';

export function audioOptions(mimeType: string, kind: 'music' | 'voice') {
  return { mimeType, audioBitsPerSecond: kind === 'music' ? 192000 : 96000 };
}

export function previewFile(element: HTMLMediaElement, file: Blob) {
  const url = URL.createObjectURL(file);
  const stop = element instanceof HTMLVideoElement ? pauseOutsideVideo(element) : undefined;
  element.src = url;
  return () => {
    stop?.();
    releaseMedia(element);
    URL.revokeObjectURL(url);
  };
}
