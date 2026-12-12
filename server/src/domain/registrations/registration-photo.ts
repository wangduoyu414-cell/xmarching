import { BizException } from '../../common/errors/biz.exception';
import { Prisma } from '../../generated/prisma/client';
import { Principal } from '../auth/sessions';
import { Files } from '../files/files';

/** A legacy image can stay on its original registration; new references must be private. */
export async function registrationPhotoReference(
  tx: Prisma.TransactionClient,
  files: Files,
  principal: Principal,
  input: string | null | undefined,
  previous: string | null,
) {
  if (input === undefined || (input && input === previous)) return previous;
  if (!input) return null;
  const photo = await files.reference(tx, principal, input, ['REGISTRATION_ATTACHMENT']);
  if (photo.bucket !== 'PRIVATE' || !['image/jpeg', 'image/png'].includes(photo.mime))
    throw new BizException('FILE_NOT_READY');
  return photo.id;
}
