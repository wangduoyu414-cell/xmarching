/**
 * 创作中心“存为作品文件”（B7-F）：预演框里校验通过的 XM_TIMELINE_V1 时间轴，
 * 存成 MARKET_ASSET 作品文件，和 PDF 拍点表、GLB 模型一起随作品保存。服务端上传确认时会再校验一遍。
 */
import { ApiError } from '@xmarching/api-types';
import { errorText } from './client';
import { UploadError } from './homework';

/** 和服务端 MARKET_TIMELINE_MAX_BYTES 一致：时间轴作品文件最大 2 MB */
export const TIMELINE_FILE_MAX_BYTES = 2 * 1024 * 1024;

/** 许可标记只限制创作中心重新上架。已购时间轴仍可在课程中使用。 */
export function canPublishTimeline(json: unknown) {
  return (
    typeof json === 'object' &&
    json !== null &&
    !Array.isArray(json) &&
    !Object.hasOwn(json, 'xmarchingLicense')
  );
}

/** 文件名用作品标题：去掉文件名里不能有的字符，最多 60 个字，没填标题就叫“时间轴” */
export function timelineFileName(title: string): string {
  const base = Array.from(
    title
      .replace(/[\\/:*?"<>|]+/g, '-')
      .replace(/\s+/g, ' ')
      .trim(),
  )
    .slice(0, 60)
    .join('')
    .trim();
  return `${base || '时间轴'}.timeline.json`;
}

/** 存成文件的文本：统一两格缩进。只改了空格、换行算同一内容，不会重复上传 */
export function timelineFileText(json: unknown): string {
  return JSON.stringify(json, null, 2);
}

/** 存文件失败时给创作者看的话 */
export function timelineSaveError(error: unknown): string {
  if (error instanceof UploadError) return '上传没成功，请检查网络后重试。';
  if (error instanceof ApiError && error.code === 'FILE_TOO_LARGE')
    return '时间轴超过 2 MB，精简后再存。';
  if (error instanceof ApiError && error.code === 'FILE_TYPE_NOT_ALLOWED')
    return '服务器校验没通过：这份时间轴可能有 XM_TIMELINE_V1 不认识的字段或取值，改好后再存。';
  return errorText(error);
}
