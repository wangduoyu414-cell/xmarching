import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { imageSize } from 'image-size';
import { PrismaClient, FilePurpose } from '../../src/generated/prisma/client';
import { Env } from '../../src/config/env';
import { Providers } from '../../src/infra/providers';
export const demoId = (key: string) =>
  '0000000000' +
  createHash('sha256')
    .update('xmarching-demo-v1:' + key)
    .digest('hex')
    .slice(0, 16)
    .toUpperCase();
export const ltext = (zh: string, en: string) => ({ 'zh-CN': zh, en });
export class DemoAssets {
  private readonly providers: Providers;
  constructor(
    private readonly db: PrismaClient,
    private readonly env: Env,
    private readonly adminId: string,
  ) {
    this.providers = new Providers(env);
  }
  async file(name: string, purpose: FilePurpose = 'CONTENT_IMAGE') {
    const id = demoId('asset:' + purpose + ':' + name);
    const existing = await this.db.file.findUnique({ where: { id } });
    if (existing) return existing.id;
    const bytes = await readFile(join(__dirname, 'assets', name));
    const size = imageSize(bytes),
      // Tests share the local storage service, but must never delete development assets.
      prefix = this.env.get('NODE_ENV') === 'test' ? 'demo/test/v1/' : 'demo/v1/',
      // Keep the published purpose prefix required by the public bucket policy.
      objectKey = purpose.toLowerCase() + '/' + prefix + name;
    const mime = name.endsWith('.png') ? 'image/png' : 'image/jpeg';
    await this.providers.s3.send(
      new PutObjectCommand({
        Bucket: this.env.get('STORAGE_PUBLIC_BUCKET'),
        Key: objectKey,
        Body: bytes,
        ContentType: mime,
      }),
    );
    await this.db.file.create({
      data: {
        id,
        bucket: 'PUBLIC',
        objectKey,
        purpose,
        originalName: 'demo-' + name,
        mime,
        size: bytes.length,
        width: size.width,
        height: size.height,
        ownerType: 'ADMIN',
        ownerId: this.adminId,
        status: 'READY',
        readyAt: new Date(),
        alt: ltext('开发演示素材', 'Development demo asset'),
      },
    });
    return id;
  }
  close() {
    this.providers.s3.destroy();
  }
}
