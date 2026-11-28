import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { imageSize } from 'image-size';
import { PrismaClient, FilePurpose } from '../../src/generated/prisma/client';
import { Env } from '../../src/config/env';
import { Providers } from '../../src/infra/providers';
// New object names keep old files immutable and avoid stale CDN/browser caches.
export const daytimeAssets: Record<string, string> = {
  'hero.jpg': 'daytime-x-field.webp',
  'stage.jpg': 'daytime-awards.webp',
  'news-1.jpg': 'daytime-x-field.webp',
  'news-2.jpg': 'daytime-awards.webp',
  'news-3.jpg': 'daytime-parade.webp',
  'base-shanghai.jpg': 'daytime-practice-hall.webp',
  'base-amsterdam.jpg': 'daytime-practice-hall.webp',
  'base-indianapolis.jpg': 'daytime-practice-hall.webp',
  'product-tshirt.jpg': 'daytime-poster-field.webp',
  'product-hoodie.jpg': 'daytime-poster-field.webp',
  'product-baton.jpg': 'daytime-parade.webp',
  'product-pins.jpg': 'daytime-awards.webp',
  'product-bottle.jpg': 'daytime-poster-field.webp',
  'product-backpack.jpg': 'daytime-poster-field.webp',
};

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
    return this.upload(daytimeAssets[name] ?? name, purpose);
  }
  async sourceFile(
    name: string,
    alt: { 'zh-CN': string; en: string },
    purpose: FilePurpose = 'CONTENT_IMAGE',
  ) {
    return this.upload(name, purpose, alt);
  }
  private async upload(name: string, purpose: FilePurpose, alt?: { 'zh-CN': string; en: string }) {
    // Development fixtures retain their established file IDs across reseeds.
    const source = alt && process.env.SEED_PUBLIC_CONTENT === 'true';
    const id = demoId((source ? 'source-asset:' : 'asset:') + purpose + ':' + name);
    const existing = await this.db.file.findUnique({ where: { id } });
    if (existing) return existing.id;
    const bytes = await readFile(join(__dirname, 'assets', name));
    const size = imageSize(bytes),
      // Tests share the local storage service, but must never delete development assets.
      prefix =
        (alt ? 'source/' : 'demo/') + (this.env.get('NODE_ENV') === 'test' ? 'test/v1/' : 'v1/'),
      // Keep the published purpose prefix required by the public bucket policy.
      objectKey = purpose.toLowerCase() + '/' + prefix + name;
    const mime = name.endsWith('.webp')
      ? 'image/webp'
      : name.endsWith('.png')
        ? 'image/png'
        : 'image/jpeg';
    await this.providers.s3.send(
      new PutObjectCommand({
        Bucket: this.env.get('STORAGE_PUBLIC_BUCKET'),
        Key: objectKey,
        Body: bytes,
        ContentType: mime,
      }),
    );
    await this.db.file.upsert({
      where: { id },
      update: {},
      create: {
        id,
        bucket: 'PUBLIC',
        objectKey,
        purpose,
        originalName: alt ? name : 'demo-' + name,
        mime,
        size: bytes.length,
        width: size.width,
        height: size.height,
        ownerType: 'ADMIN',
        ownerId: this.adminId,
        status: 'READY',
        readyAt: new Date(),
        alt: alt ?? ltext('开发演示素材', 'Development demo asset'),
      },
    });
    return id;
  }
  close() {
    this.providers.s3.destroy();
  }
}
