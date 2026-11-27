import type { Area } from 'react-easy-crop';

export type ImageSource = File | { url: string | (() => Promise<string>); name?: string };
export function isImageFile(file: File) {
  return /^image\//i.test(file.type) || (!file.type && /\.(jpe?g|png|webp|gif)$/i.test(file.name));
}

export async function loadSource(source: ImageSource, signal: AbortSignal) {
  if (source instanceof File) return source;
  const url = typeof source.url === 'function' ? await source.url() : source.url;
  const response = await fetch(url, { signal, credentials: 'omit' });
  if (!response.ok) throw new Error('image unavailable');
  const blob = await response.blob();
  const name = source.name || new URL(url, location.href).pathname.split('/').pop() || 'image';
  return new File([blob], name, { type: blob.type });
}
export async function mayAnimate(file: File) {
  if (file.type === 'image/gif') return true;
  if (!['image/webp', 'image/png'].includes(file.type)) return false;
  const header = new TextDecoder('latin1').decode(await file.slice(0, 65536).arrayBuffer());
  return file.type === 'image/webp' ? header.includes('ANIM') : header.includes('acTL');
}
export function outputSize({ width, height }: Pick<Area, 'width' | 'height'>) {
  // Bound canvas memory on mobile without enlarging the source.
  const scale = Math.min(1, 8192 / Math.max(width, height), Math.sqrt(16777216 / (width * height)));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}
export async function renderCrop(image: HTMLImageElement, file: File, area: Area) {
  const canvas = document.createElement('canvas');
  const size = outputSize(area);
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas unavailable');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, area.x, area.y, area.width, area.height, 0, 0, size.width, size.height);
  const mime = ['image/jpeg', 'image/webp'].includes(file.type) ? file.type : 'image/png';
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode failed'))), mime, 0.94),
  );
  // Browsers can fall back to PNG if their encoder does not support the requested format.
  const ext = blob.type === 'image/jpeg' ? 'jpg' : blob.type === 'image/webp' ? 'webp' : 'png';
  return new File([blob], (file.name.replace(/\.[^.]+$/, '') || 'image') + '.' + ext, {
    type: blob.type,
  });
}
