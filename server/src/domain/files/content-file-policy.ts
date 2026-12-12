import { BizException } from '../../common/errors/biz.exception';
import { Principal } from '../auth/sessions';

export const CONTENT_FILE_PURPOSES = ['CONTENT_IMAGE', 'QR_CODE'];
export const contentFileOnly = (p: Principal) =>
  p.typ === 'admin' &&
  p.permissions.includes('file:content') &&
  !p.permissions.includes('file:write');

export function assertContentUpload(p: Principal, purpose: string, bucket: string, mime: string) {
  if (
    contentFileOnly(p) &&
    (!CONTENT_FILE_PURPOSES.includes(purpose) || bucket !== 'PUBLIC' || !mime.startsWith('image/'))
  )
    throw new BizException('FORBIDDEN');
}

export function assertContentFile(
  p: Principal,
  file: {
    id: string;
    purpose: string;
    bucket: string;
    mime: string;
    ownerType: string;
    ownerId: string | null;
  },
  retainedIds: readonly string[] = [],
) {
  if (!contentFileOnly(p)) return;
  assertContentUpload(p, file.purpose, file.bucket, file.mime);
  if (file.ownerType !== 'ADMIN' || (file.ownerId !== p.id && !retainedIds.includes(file.id)))
    throw new BizException('FORBIDDEN');
}
