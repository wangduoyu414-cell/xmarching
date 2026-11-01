import 'reflect-metadata';
import { Response } from 'express';
import { generate, generateSecret } from 'otplib';
import { AdminAuth } from '../src/domain/auth/admin-auth';
import { Db } from '../src/infra/prisma';
import { RedisStore } from '../src/infra/redis';
import { Providers } from '../src/infra/providers';
import { Env } from '../src/config/env';
import { Audit } from '../src/common/audit';
import { Sessions } from '../src/domain/auth/sessions';
import { encrypt, sha256 } from '../src/common/crypto';
import { testEnv } from './env';
import { AdminManagement } from '../src/domain/auth/admin-management';

describe('P0 security regressions', () => {
  beforeEach(() => Object.assign(process.env, testEnv()));
  function fixture() {
    const env = new Env();
    const secret = generateSecret();
    const admin = {
      id: 'admin',
      username: 'admin',
      status: 'ACTIVE',
      deletedAt: null,
      passwordHash: 'new-password-hash',
      totpEnabled: true,
      totpSecretCipher: encrypt(secret, env),
      lockedUntil: null,
    };
    const credential = sha256(
      admin.passwordHash + ':' + admin.totpSecretCipher + ':' + admin.totpEnabled,
    );
    const tx = {
      admin: {
        findUnique: jest.fn().mockResolvedValue(admin),
        update: jest.fn().mockResolvedValue(admin),
      },
      $queryRaw: jest.fn(),
    };
    const db = {
      client: {
        admin: tx.admin,
        $transaction: jest.fn(async (fn: (x: typeof tx) => Promise<unknown>) => fn(tx)),
      },
    } as unknown as Db;
    const redis = {
      client: {
        eval: jest
          .fn()
          .mockResolvedValue(JSON.stringify({ adminId: admin.id, attempts: 1, credential })),
        getdel: jest.fn().mockResolvedValue('ticket'),
        ttl: jest.fn().mockResolvedValue(-1),
        del: jest.fn(),
      },
    };
    const sessions = { issue: jest.fn() };
    const audit = { write: jest.fn() };
    const auth = new AdminAuth(
      db,
      redis as unknown as RedisStore,
      env,
      {} as Providers,
      sessions as unknown as Sessions,
      audit as unknown as Audit,
    );
    return { admin, credential, secret, auth, redis, sessions, tx };
  }
  test('A0-6 outstanding MFA ticket cannot survive password reset', async () => {
    const f = fixture();
    f.redis.client.eval.mockResolvedValue(
      JSON.stringify({ adminId: f.admin.id, attempts: 1, credential: 'old-password-fingerprint' }),
    );
    await expect(
      f.auth.mfa({ mfaTicket: 'ticket', code: '123456' }, {} as Response, '', ''),
    ).rejects.toMatchObject({ code: 'LOGIN_FAILED' });
    expect(f.sessions.issue).not.toHaveBeenCalled();
  });
  test('A0-6 pending MFA cannot bypass a later lockout', async () => {
    const f = fixture();
    f.redis.client.ttl.mockResolvedValue(1800);
    const code = await generate({ secret: f.secret });
    await expect(
      f.auth.mfa({ mfaTicket: 'ticket', code }, {} as Response, '', ''),
    ).rejects.toMatchObject({ code: 'TOO_MANY_LOGIN_ATTEMPTS' });
    expect(f.sessions.issue).not.toHaveBeenCalled();
    expect(f.tx.admin.update).not.toHaveBeenCalled();
  });
  test('role edit rolls back when its audit write fails', async () => {
    let persisted = { name: 'Before' };
    const tx = {
      role: {
        findUnique: async () => ({ id: 'role', code: 'CUSTOM', ...persisted }),
        update: async ({ data }: { data: { name: string } }) => {
          persisted = { ...data };
          return persisted;
        },
      },
      $queryRaw: async () => [],
    };
    const db = {
      client: {
        $transaction: async (fn: (databaseTx: typeof tx) => Promise<unknown>) => {
          const old = { ...persisted };
          try {
            return await fn(tx);
          } catch (e) {
            persisted = old;
            throw e;
          }
        },
      },
    } as unknown as Db;
    const audit = { write: jest.fn().mockRejectedValue(new Error('audit database unavailable')) };
    const service = new AdminManagement(db, audit as unknown as Audit);
    await expect(
      service.updateRole('role', { name: 'After' }, { adminId: 'admin', ip: '', ua: '' }),
    ).rejects.toThrow('audit database unavailable');
    expect(persisted.name).toBe('Before');
    expect(audit.write.mock.calls[0][1]).toBe(tx);
  });
});
