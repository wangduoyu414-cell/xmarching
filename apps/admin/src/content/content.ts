import { useQuery } from '@tanstack/react-query';
import type { ResponseData } from '@xmarching/api-types';
import { call, client } from '../api';
import { webUrl } from '../config';
import { getLocale } from '../i18n';
import type { ContentLocale } from './text';
import { reusablePolicy, transferFile, UploadError, type UploadPolicy } from './upload-transfer';

export * from './text';

export type ArticleCategory = ResponseData<
  '/api/admin/v1/article-categories',
  'get'
>['items'][number];
export type ArticleListItem = ResponseData<'/api/admin/v1/articles', 'get'>['items'][number];
export type Article = ResponseData<'/api/admin/v1/articles/{id}', 'get'>;
export type ArticleStatus = Article['status'];
export type ContentPage = ResponseData<'/api/admin/v1/pages/{key}', 'get'>;
export type PageVersion = ResponseData<'/api/admin/v1/pages/{key}/versions', 'get'>[number];

/**
 * 内容可以填写的语言：取官网站点配置里启用的语言。
 * 不用后台的语言管理接口，那个需要“设置”权限，编辑人员不一定有。
 */
export const siteQuery = {
  queryKey: ['content-locales'],
  queryFn: () => call(() => client.GET('/api/v1/site')),
  staleTime: 10 * 60_000,
};
export function useContentLocales() {
  const query = useQuery({
    ...siteQuery,
    select: (site): ContentLocale[] =>
      site.locales.map((locale) => ({
        code: locale.code,
        name: locale.nativeName,
        isDefault: locale.code === site.defaultLocale,
      })),
  });
  const locales = query.data ?? [];
  return {
    locales,
    defaultLocale: locales.find((locale) => locale.isDefault)?.code ?? 'zh-CN',
    loading: query.isLoading,
  };
}

export type UploadedFile = ResponseData<'/api/admin/v1/uploads/{fileId}/complete', 'post'>;
type UploadPurpose =
  | 'OPPORTUNITY_ATTACHMENT'
  | 'MATCHING_ATTACHMENT'
  | 'ORG_INVOICE'
  | 'ORG_PRODUCT_IMAGE'
  | 'GEAR_MODEL_3D'
  | 'HOMEWORK_FEEDBACK'
  | 'CONTENT_IMAGE'
  | 'BANNER_IMAGE'
  | 'YEARBOOK_COVER'
  | 'QR_CODE'
  | 'DOCUMENT'
  | 'RESULT_IMPORT'
  | 'REGISTRATION_DOCUMENT';

export { UploadError };

/**
 * 上传文件：向后端要签名 → 直接传到对象存储 → 通知后端核验。
 * 只有核验通过（complete）的文件才能被内容引用（P1 交接单“前端联调”）。
 */
export async function uploadFile(
  file: File,
  purpose: UploadPurpose,
  transfer?: {
    signal: AbortSignal;
    resume?: UploadPolicy;
    sending: (policy: UploadPolicy) => void;
    verifying: (id: string) => void;
  },
): Promise<UploadedFile> {
  const signal = transfer?.signal;
  signal?.throwIfAborted();
  const policy =
    reusablePolicy(transfer?.resume, Date.now()) ??
    (await call(
      () =>
        client.POST('/api/admin/v1/uploads/policy', {
          signal,
          body: {
            fileName: file.name,
            contentType: file.type || 'application/octet-stream',
            size: file.size,
            purpose,
          },
        }),
      signal,
    ));
  transfer?.sending(policy);
  await transferFile(file, policy, signal);
  transfer?.verifying(policy.fileId);
  return completeUpload(policy.fileId, signal);
}

export async function completeUpload(fileId: string, signal?: AbortSignal): Promise<UploadedFile> {
  signal?.throwIfAborted();
  const confirmed = await call(
    () =>
      client.POST('/api/admin/v1/uploads/{fileId}/complete', {
        signal,
        params: { path: { fileId } },
      }),
    signal,
  );
  if (confirmed?.id !== fileId)
    throw new UploadError(
      getLocale() === 'en'
        ? 'Check the uploaded file before retrying. The receipt could not be verified.'
        : '未收到有效的入库回执，请先核对文件。',
    );
  return confirmed;
}

type PreviewType = 'article' | 'page' | 'expert' | 'base' | 'product' | 'team' | 'work' | 'event';

/**
 * 在官网打开草稿预览（token 30 分钟有效）。
 * 先同步打开新窗口再填地址：等接口返回后才打开会被浏览器当成弹窗拦掉。
 */
export async function openPreview(
  type: PreviewType,
  id: string,
  locale: string,
  expected?: { eventVersion: number; draftVersion?: number },
) {
  const win = window.open('about:blank', '_blank');
  try {
    const { previewPath } = await call(() =>
      client.POST('/api/admin/v1/preview-tokens', { body: { type, id, ...expected } }),
    );
    if (win) win.location.href = webUrl(locale, previewPath);
  } catch (error) {
    win?.close();
    throw error;
  }
}
