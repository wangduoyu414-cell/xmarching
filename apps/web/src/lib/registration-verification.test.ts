import { describe, expect, it } from 'vitest';
import { registrationCodeKey } from './registration-verification';

const student = {
  guardian: true,
  username: 'brass_1',
  guardianPhone: { countryCode: '+86', number: '13800000000' },
  phone: { countryCode: '+86', number: '13800000000' },
  email: 'student@example.test',
  channel: 'SMS' as const,
};

describe('注册验证码的接收人和用途', () => {
  it('同一监护手机给两个学生注册时，验证码与倒计时分别处理', () => {
    expect(registrationCodeKey(student)).not.toBe(
      registrationCodeKey({ ...student, username: 'brass_2' }),
    );
    expect(registrationCodeKey(student)).toBe(
      registrationCodeKey({ ...student, username: ' BRASS_1 ' }),
    );
  });
  it('切换为本人验证、改区号或改手机号时不沿用旧验证码', () => {
    const other = { ...student.guardianPhone, number: '13900000000' };
    for (const change of [
      { guardian: false },
      { guardianPhone: other },
      { guardianPhone: { ...student.guardianPhone, countryCode: '+1' } },
    ])
      expect(registrationCodeKey(student)).not.toBe(registrationCodeKey({ ...student, ...change }));
  });
  it('未使用的联系方式不会影响验证码', () => {
    const self = { ...student, guardian: false, channel: 'EMAIL' as const };
    expect(registrationCodeKey(self)).toBe(
      registrationCodeKey({ ...self, phone: { countryCode: '+1', number: '' } }),
    );
    expect(registrationCodeKey(self)).not.toBe(
      registrationCodeKey({ ...self, email: 'other@example.test' }),
    );
  });
});
