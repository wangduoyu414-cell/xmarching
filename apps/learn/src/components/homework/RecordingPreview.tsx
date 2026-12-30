'use client';

import { useEffect, useRef } from 'react';
import { previewFile } from '@/lib/media-budget';

export function RecordingPreview({
  file,
  video,
  className,
}: {
  file: Blob;
  video: boolean;
  className: string;
}) {
  const camera = useRef<HTMLVideoElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const element = video ? camera.current : audio.current;
    if (element) return previewFile(element, file);
  }, [file, video]);
  return video ? (
    <video ref={camera} controls playsInline preload="metadata" className={className} />
  ) : (
    <audio ref={audio} controls preload="metadata" className={className} />
  );
}
