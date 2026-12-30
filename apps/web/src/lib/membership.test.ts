import { describe, expect, it } from 'vitest';
import {
  blocksNewRegistration,
  discountText,
  effectiveMembershipStatus,
  isValidIdNumber,
  needsOrganization,
  type Membership,
} from './membership';

const record = (patch: Partial<Membership>) =>
  ({ status: 'APPROVED', validTo: null, ...patch }) as Membership;

describe('会员登记', () => {
  it('身份证校验出生日期和校验码，末位 x 不分大小写', () => {
    expect(isValidIdNumber('ID_CARD', '11010519491231002X')).toBe(true);
    expect(isValidIdNumber('ID_CARD', '11010519491231002x')).toBe(true);
    expect(isValidIdNumber('ID_CARD', '110105194912310021')).toBe(false);
    expect(isValidIdNumber('ID_CARD', '110105194902300020')).toBe(false);
  });

  it('护照和其他证件按长度和字符校验', () => {
    expect(isValidIdNumber('PASSPORT', 'e1234 5678')).toBe(true);
    expect(isValidIdNumber('PASSPORT', 'E12')).toBe(false);
    expect(isValidIdNumber('OTHER', 'HK-1234')).toBe(true);
    expect(isValidIdNumber('OTHER', 'A_123')).toBe(false);
  });

  it('待审核或有效期内不能再登记', () => {
    expect(blocksNewRegistration(null)).toBe(false);
    expect(blocksNewRegistration(record({ status: 'PENDING' }))).toBe(true);
    expect(blocksNewRegistration(record({ validTo: '2999-01-01T00:00:00Z' }))).toBe(true);
    expect(blocksNewRegistration(record({ validTo: '2000-01-01T00:00:00Z' }))).toBe(false);
    expect(blocksNewRegistration(record({ status: 'REJECTED' }))).toBe(false);
  });

  it('过期任务执行前，权益、徽标和重新登记仍使用同一有效期', () => {
    const value = record({ validTo: '2026-01-01T00:00:00Z' });
    const end = Date.parse(value.validTo!);
    expect(effectiveMembershipStatus(value, end)).toBe('APPROVED');
    expect(blocksNewRegistration(value, end)).toBe(true);
    expect(effectiveMembershipStatus(value, end + 1)).toBe('EXPIRED');
    expect(blocksNewRegistration(value, end + 1)).toBe(false);
    expect(effectiveMembershipStatus({ ...value, status: 'REVOKED' }, end + 1)).toBe('REVOKED');
    expect(effectiveMembershipStatus(record({}), end + 1)).toBe('APPROVED');
  });

  it('团体或乐团负责人要填单位，折扣按语言显示', () => {
    expect(needsOrganization('INDIVIDUAL', 'TEAM_LEADER')).toBe(true);
    expect(needsOrganization('INDIVIDUAL', 'ENTHUSIAST')).toBe(false);
    expect(discountText(0.85)).toEqual({ zhe: '8.5', off: 15 });
  });
});
