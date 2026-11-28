import { registrationClaimMatch } from '../src/domain/ecosystem/claim-grants';
import { verificationStatus } from '../src/domain/ecosystem/verification-state';
import { Registration, User } from '../src/generated/prisma/client';

test('automatic claims require reviewed registration and a verified matching identity', () => {
  const row = {
    userId: 'leader',
    approvedAt: new Date(),
    status: 'CONFIRMED',
    leaderPhoneCountryCode: '+86',
    leaderPhone: '13800000000',
    leaderEmail: 'leader@example.test',
  } as Registration;
  expect(registrationClaimMatch({ id: 'leader' } as User, row)).toBe(true);
  expect(
    registrationClaimMatch(
      { id: 'other', email: row.leaderEmail, phone: row.leaderPhone } as User,
      row,
    ),
  ).toBe(false);
  expect(
    registrationClaimMatch({ id: 'other', verifiedPhoneKey: '+8613800000000' } as User, row),
  ).toBe(true);
  expect(
    registrationClaimMatch({ id: 'other', verifiedEmailKey: 'LEADER@EXAMPLE.TEST' } as User, row),
  ).toBe(true);
  expect(
    registrationClaimMatch({ id: 'leader' } as User, {
      ...row,
      approvedAt: null,
      status: 'SUBMITTED',
    }),
  ).toBe(false);
  expect(registrationClaimMatch({ id: 'leader' } as User, { ...row, status: 'CANCELLED' })).toBe(
    false,
  );
});
test('certification expires at its exact validity boundary without a scheduled job', () => {
  const now = new Date();
  expect(verificationStatus({ status: 'APPROVED', validTo: now }, now)).toBe('EXPIRED');
  expect(verificationStatus({ status: 'APPROVED', validTo: null }, now)).toBe('APPROVED');
  expect(verificationStatus({ status: 'REVOKED', validTo: now }, now)).toBe('REVOKED');
});
