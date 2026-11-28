import { imageSize } from 'image-size';
export const MIME_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/aac': 'aac',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
  'audio/webm': 'webm',
  'audio/wav': 'wav',
};
export function sniffFile(
  data: Buffer,
  mime: string,
): { width: number | null; height: number | null } | null {
  if (mime.startsWith('image/')) {
    // Restrict the parser to the four allowed formats before invoking any decoder.
    const type = data.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
      ? 'png'
      : data.subarray(0, 3).equals(Buffer.from([255, 216, 255]))
        ? 'jpg'
        : ['GIF87a', 'GIF89a'].includes(data.subarray(0, 6).toString('ascii'))
          ? 'gif'
          : data.subarray(0, 4).toString('ascii') === 'RIFF' &&
              data.subarray(8, 12).toString('ascii') === 'WEBP'
            ? 'webp'
            : null;
    if (!type || MIME_EXT[mime] !== type) return null;
    try {
      const size = imageSize(data);
      if (
        size.type !== type ||
        !Number.isSafeInteger(size.width) ||
        !Number.isSafeInteger(size.height) ||
        size.width <= 0 ||
        size.height <= 0 ||
        size.width > 2147483647 ||
        size.height > 2147483647
      )
        return null;
      return { width: size.width, height: size.height };
    } catch {
      return null;
    }
  }
  if (mime === 'application/pdf' && data.subarray(0, 5).toString('ascii') === '%PDF-')
    return { width: null, height: null };
  // Judge recordings: MP3 (ID3 tag or MPEG frame sync) and M4A (ISO base media "ftyp" box).
  if (
    mime === 'audio/mpeg' &&
    (data.subarray(0, 3).toString('ascii') === 'ID3' ||
      (data.length > 1 && data[0] === 0xff && (data[1] & 0xe0) === 0xe0))
  )
    return { width: null, height: null };
  if (
    ['audio/mp4', 'audio/x-m4a', 'video/mp4'].includes(mime) &&
    data.subarray(4, 8).toString('ascii') === 'ftyp'
  )
    return { width: null, height: null };
  if (mime === 'video/quicktime' && data.subarray(4, 12).toString('ascii') === 'ftypqt  ')
    return { width: null, height: null };
  // ADTS: 12-bit sync, zero layer bits and a valid sample-rate index.
  if (
    mime === 'audio/aac' &&
    data.length >= 7 &&
    data[0] === 0xff &&
    (data[1] & 0xf6) === 0xf0 &&
    ((data[2] >> 2) & 0x0f) < 13
  )
    return { width: null, height: null };
  if (
    ['video/webm', 'audio/webm'].includes(mime) &&
    data.subarray(0, 4).equals(Buffer.from('1a45dfa3', 'hex')) &&
    data.subarray(0, 4096).includes(Buffer.from('webm'))
  )
    return { width: null, height: null };
  if (
    mime === 'audio/wav' &&
    data.subarray(0, 4).toString('ascii') === 'RIFF' &&
    data.subarray(8, 12).toString('ascii') === 'WAVE'
  )
    return { width: null, height: null };
  if (
    ['xlsx', 'docx'].includes(MIME_EXT[mime]) &&
    data.subarray(0, 4).equals(Buffer.from([80, 75, 3, 4]))
  )
    return { width: null, height: null };
  return null;
}
