import 'reflect-metadata';
import { Consents, REGISTRATION_CONSENTS } from '../src/domain/auth/consents';
import { ConsentDocKey } from '../src/generated/prisma/client';
import { Db } from '../src/infra/prisma';
import { Pages } from '../src/domain/content/pages';

test.each([
  ['registration', REGISTRATION_CONSENTS],
  ['membership', ['MEMBERSHIP_NOTICE', 'ID_INFO_NOTICE']],
  ['guardian', ['GUARDIAN_NOTICE']],
] as [string, ConsentDocKey[]][])(
  '%s requires all current published snapshots',
  async (_, keys) => {
    const pages = keys.map((key) => ({ key, currentVersion: 2, publishedAt: new Date() }));
    const items = keys.map((key) => ({ key, version: 2 }));
    const snapshots = keys.map((pageKey) => ({ pageKey, versionNo: 2, title: { en: 'Title' } }));
    const client = {
      page: { findMany: async () => pages, count: async () => pages.length },
      pageVersion: {
        findMany: async ({ where }: { where: { OR: { pageKey: string; versionNo: number }[] } }) =>
          snapshots.filter((s) =>
            where.OR.some((row) => row.pageKey === s.pageKey && row.versionNo === s.versionNo),
          ),
      },
      locale: {
        findMany: async () => [{ code: 'en', enabled: true, isDefault: true, fallbackChain: [] }],
      },
    };
    const db = { client } as unknown as Db;
    const consents = new Consents(db);
    const service = Object.assign(Object.create(Pages.prototype), {
      db,
      presentation: { metadata: async () => ({}) },
    }) as Pages;
    const list = () => service.list({ page: 1, pageSize: 20 });
    await expect(consents.validate(items, keys, 'en')).resolves.toBeUndefined();
    expect((await list()).items.every((page) => page.hasPublishedSnapshot)).toBe(true);
    snapshots[0].versionNo = 1;
    await expect(consents.validate(items, keys, 'en')).rejects.toMatchObject({
      code: 'CONSENT_OUTDATED',
    });
    expect((await list()).items[0].hasPublishedSnapshot).toBe(false);
    pages.shift();
    await expect(consents.validate(items, keys, 'en')).rejects.toMatchObject({
      code: 'CONSENT_OUTDATED',
    });
  },
);
