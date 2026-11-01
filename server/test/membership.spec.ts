import { Prisma } from '../src/generated/prisma/client';
import { auditValue } from '../src/common/audit';
import { normalizeIdentity, maskIdentity, membershipEnd } from '../src/domain/memberships/identity';
describe('Membership identity and validity boundaries', () => {
  test('checks ID checksum and calendar date, normalizes passport without silently changing OTHER case', () => {
    expect(normalizeIdentity('ID_CARD', '11010519491231002x')).toBe('11010519491231002X');
    expect(() => normalizeIdentity('ID_CARD', '110105194912310021')).toThrow();
    expect(() => normalizeIdentity('ID_CARD', '110105200002300021')).toThrow();
    expect(normalizeIdentity('PASSPORT', ' ab 123 ')).toBe('AB123');
    expect(normalizeIdentity('OTHER', 'aB-123')).toBe('aB-123');
    expect(() => normalizeIdentity('OTHER', '<script>')).toThrow();
  });
  test('masks even the shortest permitted identifiers without exposing every original character', () => {
    expect(maskIdentity('ID_CARD', '11010519491231002X')).toBe('1101**********002X');
    expect(maskIdentity('OTHER', 'ABCD')).toBe('AB*D');
    expect(maskIdentity('PASSPORT', 'AB123')).toBe('AB*23');
    expect(maskIdentity('PASSPORT', 'AB12345')).toBe('AB**345');
  });
  test('month arithmetic clamps the day and uses Shanghai end-of-day', () => {
    expect(membershipEnd(new Date('2024-01-31T12:00:00Z'), 1)?.toISOString()).toBe(
      '2024-02-29T15:59:59.000Z',
    );
    expect(membershipEnd(new Date('2024-02-29T12:00:00Z'), 12)?.toISOString()).toBe(
      '2025-02-28T15:59:59.000Z',
    );
    expect(membershipEnd(new Date(), null)).toBeNull();
  });
});

test('audit JSON normalizes database decimal/date values before redacting secrets', () => {
  expect(
    auditValue({
      rate: new Prisma.Decimal('0.85'),
      at: new Date('2026-11-01T00:00:00Z'),
      idNumber: 'ABZDE',
    }),
  ).toEqual({ rate: '0.85', at: '2026-11-01T00:00:00.000Z', idNumber: '***' });
});
