import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { requireStudentName } from '../src/domain/auth/account-state';
import { UserAuth } from '../src/domain/auth/user-auth';
import { RegisterDto, StudentRegisterDto } from '../src/domain/auth/user.dto';
import { canRecoverStudent, Verification } from '../src/domain/auth/verification';
import { policyMinor } from '../src/domain/ecosystem/policies';
import type { AuthPolicy } from '../src/domain/site/settings';
import type { User } from '../src/generated/prisma/client';

const parent = { countryCode: '+86', number: '13900000001' };
const sample: StudentRegisterDto = {
  nickname: '学生',
  username: 'drum_8',
  password: 'TestPassword1',
  birthDate: '2013-08-10',
  consents: [
    { key: 'USER_AGREEMENT', version: 1 },
    { key: 'PRIVACY_POLICY', version: 1 },
  ],
  guardian: { phone: parent, consentVersion: 1 },
  verify: { channel: 'SMS' as const, code: '123456' },
};
const personal = { ...sample, guardian: undefined, phone: parent };
const validStudent = (input: object) =>
  validateSync(plainToInstance(StudentRegisterDto, input), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });

test('student form accepts a guardian or own SMS without an email while the original adult form still requires a real name', () => {
  expect(validStudent(sample)).toHaveLength(0);
  expect(validStudent(personal)).toHaveLength(0);
  for (const username of ['13900000001', 'e@domain.com', 'x', 'a b'])
    expect(validStudent({ ...sample, username }).map((e) => e.property)).toContain('username');
  expect(
    validStudent({ ...sample, guardian: { consentVersion: 1 } }).map((e) => e.property),
  ).toContain('guardian');
  const adult = plainToInstance(RegisterDto, {
    ...personal,
    birthDate: '1990-01-01',
    occupation: 'Musician',
    email: 'personal@example.org',
  });
  expect(validateSync(adult).map((e) => e.property)).toEqual(['realName']);
});

test('the business-day birthday boundaries for 14 and 18 are distinct and stricter configuration is respected', async () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-08-09T16:00:00Z'));
  try {
    const auth = new UserAuth(
      ...([
        {},
        {},
        {},
        {},
        { target: jest.fn() },
        {},
        { get: async () => ({ sensitiveWords: [] }) },
      ] as unknown as ConstructorParameters<typeof UserAuth>),
    );
    const base = { minorAgeThreshold: 14, minorPolicy: 'GUARDIAN_DECLARATION' } as AuthPolicy;
    const profile = (date: string, policy = base) =>
      auth['profile']({ ...personal, birthDate: date }, policy, 'student');
    await expect(profile('2012-08-11')).rejects.toMatchObject({ code: 'MINOR_CONSENT_REQUIRED' });
    await expect(profile('2012-08-11', { ...base, minorAgeThreshold: 12 })).rejects.toMatchObject({
      code: 'MINOR_CONSENT_REQUIRED',
    });
    await expect(auth['profile'](sample, base, 'standard')).rejects.toMatchObject({
      code: 'MINOR_CONSENT_REQUIRED',
    });
    await expect(auth['profile'](sample, base, 'student')).resolves.toMatchObject({
      isMinor: true,
    });
    await expect(
      auth['profile'](sample, { ...base, minorPolicy: 'BLOCK' }, 'student'),
    ).rejects.toMatchObject({ code: 'MINOR_NOT_ALLOWED' });
    await expect(profile('2012-08-10')).resolves.toMatchObject({ isMinor: false });
    await expect(profile('2012-08-10', { ...base, minorAgeThreshold: 16 })).rejects.toMatchObject({
      code: 'MINOR_CONSENT_REQUIRED',
    });
    const teen = await profile('2008-08-11');
    expect(policyMinor(teen)).toBe(true);
    await expect(profile('2008-08-10')).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(profile('2013-02-30')).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  } finally {
    jest.useRealTimers();
  }
});

test('a concurrent update cannot turn a legacy minor into an adult between validation and the write', async () => {
  const update = jest.fn();
  const db = {
    client: {
      $transaction: async (work: (tx: unknown) => Promise<void>) => work({ user: { update } }),
    },
  };
  const auth = new UserAuth(
    ...([
      db,
      {},
      {},
      {},
      {},
      {},
      { get: async () => ({ minorAgeThreshold: 14, minorPolicy: 'GUARDIAN_DECLARATION' }) },
    ] as unknown as ConstructorParameters<typeof UserAuth>),
  );
  const adult = { username: null, isMinor: false, birthDate: new Date('1990-01-01') } as User;
  const teen = { ...adult, birthDate: new Date(`${new Date().getUTCFullYear() - 16}-01-01`) };
  jest.spyOn(auth, 'user').mockResolvedValue(adult);
  const lock = jest.spyOn(auth, 'lockUser').mockResolvedValue(teen);
  await expect(
    auth.update(
      'legacy',
      { birthDate: '1991-01-01' },
      {} as Parameters<UserAuth['update']>[2],
      'zh-CN',
    ),
  ).rejects.toMatchObject({
    code: 'VALIDATION_FAILED',
    details: { field: 'birthDate' },
  });
  expect(lock).toHaveBeenCalled();
  expect(update).not.toHaveBeenCalled();
  expect(() =>
    auth['assertProfileChange']({ ...adult, birthDate: null }, { birthDate: '1991-01-01' }),
  ).not.toThrow();
  expect(() =>
    auth['assertProfileChange']({ ...adult, isMinor: true }, { birthDate: '1991-01-01' }),
  ).toThrow();
});

test('one phone can serve siblings without interchangeable registration, login and recovery codes', () => {
  const codes = new Verification(...([] as unknown as ConstructorParameters<typeof Verification>));
  const target = { channel: 'SMS' as const, value: parent.countryCode + parent.number };
  const registration = codes['key'](target, 'GUARDIAN_REGISTER', 'DRUM_8');
  expect(registration).toBe(codes['key'](target, 'GUARDIAN_REGISTER', 'drum_8'));
  expect(
    new Set([
      registration,
      codes['key'](target, 'GUARDIAN_REGISTER', 'drum_9'),
      codes['key'](target, 'GUARDIAN_RESET', 'drum_8'),
      codes['key'](target, 'RESET_PASSWORD'),
      codes['key'](target, 'REGISTER'),
    ]).size,
  ).toBe(5);
  expect(() => codes['key'](target, 'GUARDIAN_RESET')).toThrow();
  expect(() =>
    codes['key']({ ...target, channel: 'EMAIL' }, 'GUARDIAN_REGISTER', 'drum_8'),
  ).toThrow();
  const child = {
    status: 'ACTIVE',
    username: 'drum_8',
    guardianPhone: target.value,
    guardianPhoneVerifiedAt: new Date(),
  } as User;
  expect(canRecoverStudent(child, target, 'DRUM_8')).toBe(true);
  const oldProof = codes.own({ ...child, id: 'student' }, 'SMS');
  expect(oldProof).toEqual({ ...target, proofUserId: 'student' });
  for (const scene of ['VERIFY_OLD', 'DELETE_ACCOUNT'] as const) {
    expect(codes['key'](oldProof, scene)).not.toBe(codes['key'](target, scene));
    expect(codes['key'](oldProof, scene)).not.toBe(
      codes['key']({ ...oldProof, proofUserId: 'sibling' }, scene),
    );
  }
  expect(() => codes.own({ ...child, verifiedEmailKey: 'me@example.test' }, 'SMS')).toThrow();
  expect(() => codes.own({ ...child, guardianPhoneVerifiedAt: null }, 'SMS')).toThrow();
  expect(canRecoverStudent(child, target, 'drum_9')).toBe(false);
  expect(canRecoverStudent(child, { ...target, value: '+8613900000002' }, 'drum_8')).toBe(false);
  expect(canRecoverStudent({ ...child, status: 'DISABLED' }, target, 'drum_8')).toBe(false);
  expect(canRecoverStudent({ ...child, guardianPhoneVerifiedAt: null }, target, 'drum_8')).toBe(
    false,
  );
});

test('student-only profile challenge names the missing field and permits an existing account', () => {
  expect(() => requireStudentName({ username: 'drum_8', realName: '  ' })).toThrow(
    expect.objectContaining({ code: 'PROFILE_INCOMPLETE', details: { fields: ['realName'] } }),
  );
  expect(() => requireStudentName({ username: 'drum_8', realName: '学生' })).not.toThrow();
  expect(() => requireStudentName({ username: null, realName: null })).not.toThrow();
});
