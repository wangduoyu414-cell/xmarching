import { useEffect, useRef, useState } from 'react';
import { FileOutlined } from '@ant-design/icons';
import { createThumbnailQueue } from './asset-queue';

const previews = createThumbnailQueue();

export function AssetThumbnail({ source, alt }: { source: string | File; alt: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState<string | File>();
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let observer: IntersectionObserver | undefined;
    let image: HTMLImageElement | undefined;
    let disposed = false;
    let started = false;
    const load = async () => {
      if (disposed) return;
      started = true;
      observer?.disconnect();
      image = new Image();
      image.decoding = 'async';
      const timeout = window.setTimeout(() => image?.removeAttribute('src'), 20000);
      let local: string | undefined;
      try {
        if (typeof source === 'string') image.src = source;
        else image.src = local = URL.createObjectURL(source);
        await image.decode();
        if (disposed) return;
        const scale = Math.min(
          canvas.width / image.naturalWidth,
          canvas.height / image.naturalHeight,
        );
        const w = image.naturalWidth * scale;
        const h = image.naturalHeight * scale;
        canvas
          .getContext('2d')
          ?.drawImage(image, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
        setFailed(undefined);
      } catch {
        if (!disposed) setFailed(source);
      } finally {
        window.clearTimeout(timeout);
        image.removeAttribute('src');
        image = undefined;
        if (local) URL.revokeObjectURL(local);
      }
    };
    if (typeof IntersectionObserver === 'undefined') previews.add(load);
    else {
      observer = new IntersectionObserver(([entry]) => {
        if (disposed || started) return;
        if (entry.isIntersecting) previews.add(load);
        else previews.remove(load);
      });
      observer.observe(canvas);
    }
    return () => {
      disposed = true;
      observer?.disconnect();
      previews.remove(load);
      image?.removeAttribute('src');
      canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
    };
  }, [source]);
  if (failed === source) return <FileOutlined aria-label={alt || undefined} />;
  return (
    <canvas
      ref={ref}
      width={128}
      height={96}
      aria-label={alt || undefined}
      aria-hidden={!alt}
      role="img"
    />
  );
}
