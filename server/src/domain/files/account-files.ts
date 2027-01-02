import { pendingObjectKey } from './files';
import type { Providers } from '../../infra/providers';
import type { Db } from '../../infra/prisma';
import type { FilePurpose } from '../../generated/prisma/client';
import { Prisma } from '../../generated/prisma/client';
const accountPurposes: FilePurpose[] = [
  'AVATAR',
  'VERIFICATION_EVIDENCE',
  'YEARBOOK_COVER',
  'ASSESSMENT_AUDIO',
  'CLOUD_BAND_MEDIA',
  'PRACTICE_VIDEO',
  'HOMEWORK_IMAGE',
  'HOMEWORK_MEDIA',
  'HOMEWORK_FEEDBACK',
];
export async function retireAccountFiles(tx: Prisma.TransactionClient, userId: string) {
  await tx.driveFile.updateMany({
    where: { userId },
    data: { status: 'REMOVED', version: { increment: 1 }, cleanupAt: new Date() },
  });
  await tx.file.updateMany({
    where: {
      ownerType: 'USER',
      ownerId: userId,
      purpose: {
        in: accountPurposes,
      },
    },
    data: { status: 'DELETED' },
  });
}

export async function purgeRetiredAccountFiles(db: Db, providers: Providers) {
  // Deleted private files remain discoverable, so storage outages are retried.
  const files = await db.client.file.findMany({
    where: {
      purpose: {
        in: accountPurposes,
      },
      ownerType: 'USER',
      status: 'DELETED',
    },
    take: 100,
  });
  for (const f of files) {
    await providers.storage.deleteObject(f.bucket, pendingObjectKey(f.objectKey));
    await providers.storage.deleteObject(f.bucket, f.objectKey);
    await db.client.file.deleteMany({ where: { id: f.id, status: 'DELETED' } });
  }
}
