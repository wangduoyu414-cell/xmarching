import type { Prisma } from '../../generated/prisma/client';
import { BizException } from '../../common/errors/biz.exception';
import type { LText } from '../../common/i18n';
import type { Principal } from '../auth/sessions';
import type { Files } from '../files/files';
import type { RichText } from './rich-text';
type MediaFields = { coverFileId?: string | null; content: LText };
/** Recheck at apply time too. Publisher may retain an editor's already approved draft files. */
export async function validateDraftFiles(
  tx: Prisma.TransactionClient,
  p: Principal,
  fields: MediaFields,
  retained: MediaFields[],
  files: Files,
  rich: RichText,
) {
  const retainedKeys = new Set(retained.flatMap((entry) => rich.imageKeys(entry.content)));
  const retainedIds = retained.map((entry) => entry.coverFileId).filter((v): v is string => !!v);
  const validate = async (fileId: string, keep: boolean) => {
    await tx.$queryRaw`SELECT id FROM files WHERE id=${fileId} FOR SHARE`;
    const file = await files.reference(tx, p, fileId, ['CONTENT_IMAGE'], keep ? [fileId] : []);
    if (file.bucket !== 'PUBLIC' || !file.mime.startsWith('image/') || file.ownerType !== 'ADMIN')
      throw new BizException('FORBIDDEN');
    if (!p.permissions.includes('file:write') && file.ownerId !== p.id && !keep)
      throw new BizException('FORBIDDEN');
  };
  let field = 'coverFileId';
  try {
    if (fields.coverFileId)
      await validate(fields.coverFileId, retainedIds.includes(fields.coverFileId));
    const imageLocale = new Map<string, string>();
    for (const [code, html] of Object.entries(fields.content)) {
      for (const key of rich.imageKeys({ [code]: html })) imageLocale.set(key, code);
    }
    for (const objectKey of [...imageLocale.keys()].sort()) {
      field = 'content.' + imageLocale.get(objectKey);
      const file = await tx.file.findUnique({ where: { objectKey } });
      if (!file) throw new BizException('FILE_NOT_READY');
      await validate(file.id, retainedKeys.has(objectKey));
    }
  } catch (error) {
    if (error instanceof BizException && ['FILE_NOT_READY', 'FORBIDDEN'].includes(error.code))
      throw new BizException(error.code, undefined, [
        { field, message: 'Choose an available public content image' },
      ]);
    throw error;
  }
}
