import 'reflect-metadata';
import { Request, Response } from 'express';
import request from 'supertest';
import { randomBytes } from 'node:crypto';
import { createApp } from '../src/bootstrap';
import { trustedProxies } from '../src/config/proxy';
import { Env, validateEnv } from '../src/config/env';
import { encrypt, decrypt } from '../src/common/crypto';
import { PrismaClient } from '../src/generated/prisma/client';
import { reencrypt } from '../scripts/reencrypt';
import { testEnv } from './env';

describe('P5 operational boundaries', () => {
  beforeEach(() =>
    Object.assign(process.env, testEnv(), { TRUST_PROXY: '', OPENAPI_EXPORT: 'true' }),
  );
  afterEach(() => {
    delete process.env.OPENAPI_EXPORT;
    delete process.env.TRUST_PROXY;
  });
  test('P5-1 forwarded addresses are ignored by default and trusted only from explicit proxy ranges', async () => {
    const app = await createApp();
    const server = app.getHttpAdapter().getInstance();
    server.get('/_proxy-test', (req: Request, res: Response) =>
      res.json({ ip: req.ip, secure: req.secure }),
    );
    try {
      await app.init();
      const spoof = await request(app.getHttpServer())
        .get('/_proxy-test')
        .set('X-Forwarded-For', '198.51.100.7')
        .set('X-Forwarded-Proto', 'https')
        .expect(200);
      expect(spoof.body.ip).not.toBe('198.51.100.7');
      expect(spoof.body.secure).toBe(false);
      server.set('trust proxy', trustedProxies('loopback'));
      const forwarded = await request(app.getHttpServer())
        .get('/_proxy-test')
        .set('X-Forwarded-For', '203.0.113.8, 198.51.100.7')
        .set('X-Forwarded-Proto', 'https')
        .expect(200);
      expect(forwarded.body).toEqual({ ip: '198.51.100.7', secure: true });
      for (const raw of [
        'true',
        '1',
        '0.0.0.0/0',
        '127.0.0.1/99',
        'host.example',
        '127.0.0.1/32/extra',
      ])
        expect(() => trustedProxies(raw)).toThrow();
      expect(trustedProxies('172.30.88.10,::1/128')).toEqual(['172.30.88.10', '::1/128']);
    } finally {
      await app.close();
    }
  }, 30000);
  test('P5-2 production rejects HTTP origins, demo seeding, weak callback secret and untrusted proxy configuration', () => {
    expect(() => validateEnv({ ...testEnv(), NODE_ENV: 'production', SEED_DEMO: 'true' })).toThrow(
      'HTTPS required',
    );
    expect(() => validateEnv({ ...testEnv(), NODE_ENV: 'production', SEED_DEMO: 'true' })).toThrow(
      'SEED_DEMO is prohibited',
    );
    expect(() => validateEnv({ ...testEnv(), PAYMENT_CALLBACK_SECRET: 'short' })).toThrow(
      'PAYMENT_CALLBACK_SECRET',
    );
    expect(() => validateEnv({ ...testEnv(), TRUST_PROXY: 'true' })).toThrow('TRUST_PROXY');
  });
  test('P5-3 encryption rotation covers identity, TOTP and queued payloads with dry-run and compare-and-swap', async () => {
    const env = new Env(),
      old = JSON.parse(env.get('ID_ENCRYPTION_KEYS')) as Record<string, string>;
    const source = [
      encrypt('synthetic-id', env),
      encrypt('synthetic-totp', env),
      encrypt('synthetic-notification', env),
      encrypt('synthetic-oauth-refresh', env),
    ];
    env.values.ID_ENCRYPTION_KEYS = JSON.stringify({
      ...old,
      '2': randomBytes(32).toString('base64'),
    });
    env.values.ID_ENCRYPTION_ACTIVE_KEY = '2';
    const fields = ['idNumberCipher', 'totpSecretCipher', 'payloadCipher', 'tokenCipher'] as const;
    const rows = fields.map(
      (field, i) =>
        ({
          id: String(i),
          [field]: i === 0 ? source[i].split(':')[1] : source[i],
          idNumberKeyVersion: 1,
        }) as Record<string, unknown>,
    );
    const updates: jest.Mock[] = [];
    const delegates = fields.map((field, i) => {
      const updateMany = jest.fn(
        async ({
          where,
          data,
        }: {
          where: Record<string, unknown>;
          data: Record<string, unknown>;
        }) => {
          if (
            rows[i][field] !== where[field] ||
            (i === 0 && rows[i].idNumberKeyVersion !== where.idNumberKeyVersion)
          )
            return { count: 0 };
          Object.assign(rows[i], data);
          return { count: 1 };
        },
      );
      updates.push(updateMany);
      return {
        findMany: async ({ cursor }: { cursor?: unknown }) => (cursor ? [] : [rows[i]]),
        updateMany,
      };
    });
    const db = {
      membership: delegates[0],
      admin: delegates[1],
      notificationDelivery: delegates[2],
      userIdentity: delegates[3],
      enrollment: { findMany: async () => [] },
      $queryRaw: jest.fn().mockResolvedValue([]),
      $executeRaw: jest.fn().mockResolvedValue(0),
    } as unknown as PrismaClient;
    const originalKinds = ['membership', 'admin', 'notificationDelivery', 'userIdentity'] as const;
    const dry = await reencrypt(db, env);
    expect(originalKinds.map((k) => dry[k].outdated)).toEqual([1, 1, 1, 1]);
    expect(updates.every((fn) => fn.mock.calls.length === 0)).toBe(true);
    const applied = await reencrypt(db, env, true);
    expect(originalKinds.map((k) => applied[k].updated)).toEqual([1, 1, 1, 1]);
    expect(rows[0].idNumberKeyVersion).toBe(2);
    expect(
      rows.map((r, i) =>
        decrypt(i === 0 ? r.idNumberKeyVersion + ':' + r[fields[i]] : String(r[fields[i]]), env),
      ),
    ).toEqual([
      'synthetic-id',
      'synthetic-totp',
      'synthetic-notification',
      'synthetic-oauth-refresh',
    ]);
    const second = await reencrypt(db, env, true);
    expect(originalKinds.map((k) => second[k].updated)).toEqual([0, 0, 0, 0]);
    rows[0].idNumberCipher = source[0].split(':')[1];
    rows[0].idNumberKeyVersion = 1;
    const concurrent = encrypt('newer-user-edit', env);
    updates[0].mockImplementationOnce(async () => {
      rows[0].idNumberCipher = concurrent.split(':')[1];
      rows[0].idNumberKeyVersion = 2;
      return { count: 0 };
    });
    expect((await reencrypt(db, env, true)).membership.updated).toBe(0);
    expect(decrypt(rows[0].idNumberKeyVersion + ':' + rows[0].idNumberCipher, env)).toBe(
      'newer-user-edit',
    );
    rows[0].idNumberCipher = source[0].split(':')[1];
    rows[0].idNumberKeyVersion = 1;
    env.values.ID_ENCRYPTION_KEYS = JSON.stringify({
      '2': JSON.parse(env.get('ID_ENCRYPTION_KEYS'))['2'],
    });
    await expect(reencrypt(db, env)).rejects.toThrow();
  });
});
