import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import { reencrypt } from '../scripts/reencrypt';
import { Env } from '../src/config/env';
import { decrypt, encrypt } from '../src/common/crypto';
import { PrismaClient } from '../src/generated/prisma/client';
import { testEnv } from './env';

function fixture(participants: unknown) {
  const enrollment = {
    findMany: jest
      .fn()
      .mockResolvedValueOnce([{ id: 'row', participants }])
      .mockResolvedValue([]),
    updateMany: jest.fn().mockResolvedValue({ count: 1 }),
  };
  const empty = { findMany: jest.fn().mockResolvedValue([]) };
  const executeRaw = jest.fn().mockResolvedValue(1);
  const db = {
    membership: empty,
    admin: empty,
    notificationDelivery: empty,
    userIdentity: empty,
    enrollment,
    $executeRaw: executeRaw,
    $queryRaw: jest.fn().mockResolvedValue([]),
  } as unknown as PrismaClient;
  return { enrollment, db, executeRaw };
}

describe('enrollment key rotation boundaries', () => {
  let env: Env;
  beforeEach(() => {
    Object.assign(process.env, testEnv());
    env = new Env();
  });
  function rotateKey() {
    env.values.ID_ENCRYPTION_KEYS = JSON.stringify({
      ...JSON.parse(env.get('ID_ENCRYPTION_KEYS')),
      '2': randomBytes(32).toString('base64'),
    });
    env.values.ID_ENCRYPTION_ACTIVE_KEY = '2';
  }
  test('rotates claim evidence and intent contacts with ciphertext compare-and-swap', async () => {
    const cipher = encrypt('synthetic-private-proof', env);
    rotateKey();
    const { db, executeRaw } = fixture([]);
    const query = db.$queryRaw as jest.Mock;
    for (const id of ['claim', 'verification', 'claimIntent'])
      query.mockResolvedValueOnce([{ id, cipher }]).mockResolvedValueOnce([]);
    const result = await reencrypt(db, env, true);
    for (const key of ['claim', 'verification', 'claimIntent'])
      expect(result[key]).toEqual({ checked: 1, outdated: 1, updated: 1 });
    expect(executeRaw.mock.calls).toHaveLength(3);
    for (const call of executeRaw.mock.calls) {
      expect(call[0].join('?')).toContain('AND BINARY');
      expect(call.at(-1)).toBe(cipher);
      expect(decrypt(call[3], env)).toBe('synthetic-private-proof');
      expect(call[3]).toMatch(/^2:/);
    }
  });
  test('preserves all fields and guards against a changed participant list', async () => {
    const original = [
      {
        name: 'Synthetic',
        idCipher: encrypt('synthetic-id', env),
        idMasked: 'sy****id',
        metadata: { retained: true },
      },
      { name: 'No ID', idCipher: null },
    ];
    rotateKey();
    const { db, executeRaw } = fixture(original);
    executeRaw.mockResolvedValue(0);
    expect((await reencrypt(db, env, true)).enrollment).toEqual({
      checked: 1,
      outdated: 1,
      updated: 0,
    });
    const [sql, next, id, previous] = executeRaw.mock.calls[0];
    expect(sql.join('?')).toContain('participants = CAST(? AS JSON)');
    expect(id).toBe('row');
    expect(JSON.parse(previous)).toEqual(original);
    const participants = JSON.parse(next);
    expect(participants[1]).toEqual(original[1]);
    expect(participants[0]).toEqual({
      ...original[0],
      idCipher: expect.stringMatching(/^2:/),
    });
    expect(decrypt(participants[0].idCipher, env)).toBe('synthetic-id');
    expect(original[0].idCipher).toMatch(/^1:/);
  });
  test('continues beyond the first page and skips absent identity ciphers', async () => {
    const { db, enrollment, executeRaw } = fixture([]);
    const rows = Array.from({ length: 100 }, (_, i) => ({
      id: String(i).padStart(3, '0'),
      participants: [],
    }));
    const original = encrypt('synthetic-id', env);
    rotateKey();
    enrollment.findMany
      .mockReset()
      .mockResolvedValueOnce(rows)
      .mockResolvedValueOnce([
        { id: '100', participants: [{ idCipher: null }, { idCipher: original }] },
      ])
      .mockResolvedValue([]);
    expect((await reencrypt(db, env)).enrollment).toEqual({ checked: 1, outdated: 1, updated: 0 });
    expect(enrollment.findMany.mock.calls[1][0]).toMatchObject({ cursor: { id: '099' }, skip: 1 });
    expect(executeRaw).not.toHaveBeenCalled();
  });
  test.each([
    {},
    [null],
    [{ idCipher: 17 }],
    [{ idCipher: '1:broken' }],
    [{ idCipher: '99:unknown-key' }],
  ])('rejects unreadable or malformed data before writing the row: %j', async (participants) => {
    const { db, executeRaw } = fixture(participants);
    await expect(reencrypt(db, env, true)).rejects.toThrow();
    expect(executeRaw).not.toHaveBeenCalled();
  });
});
