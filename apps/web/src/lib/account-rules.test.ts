import { describe, expect, it } from 'vitest';
import {
  ageOn,
  registrationMode,
  teamInviteCode,
  validUsername,
  businessToday,
  isValidBirthDate,
  isValidEmail,
  isValidPhone,
  maskEmail,
  maskPhone,
  passwordProblem,
  safeRedirect,
} from './account-rules';

describe('account rules', () => {
  it('按年龄、配置和家长自愿验证分流，临界生日以业务日为准', () => {
    const today = '2026-12-11';
    const mode = (birth: string, threshold = 14, guardian = false) =>
      registrationMode(ageOn(birth, today), threshold, true, guardian);
    expect(mode('2012-12-12', 12)).toEqual({
      student: true,
      guardianRequired: true,
      guardian: true,
    });
    expect(mode('2012-12-11')).toEqual({ student: true, guardianRequired: false, guardian: false });
    expect(mode('2012-12-11', 16).guardianRequired).toBe(true);
    expect(mode('2008-12-12', 14, true).guardian).toBe(true);
    expect(mode('2008-12-11', 14, true)).toEqual({
      student: false,
      guardianRequired: false,
      guardian: false,
    });
    expect(registrationMode(null, 14, true, false).student).toBe(false);
    expect(registrationMode(12, 14, false, false).student).toBe(false);
  });
  it('只有明确的入团路径可以触发注册入团', () => {
    expect(teamInviteCode('/learn/join/t_B-5?from=abc')).toBe('t_B-5');
    expect(teamInviteCode('/learn/children/bind?child=abc&code=123')).toBeUndefined();
    expect(teamInviteCode('/learn/join/abc/def')).toBeUndefined();
    expect(teamInviteCode('//evil.example/learn/join/abc')).toBeUndefined();
  });
  it('学生登录名范围与服务端一致', () => {
    expect(validUsername(' Ab_CD-x.2 ')).toBe(true);
    for (const value of ['x', '13800000000', 'a/b', 'a@b.co', 'a'.repeat(51)])
      expect(validUsername(value)).toBe(false);
  });
  it('手机号：+86 为 11 位且以 1 开头，其他为 4–14 位且总长不超过 15 位', () => {
    expect(isValidPhone('+86', '13800000000')).toBe(true);
    expect(isValidPhone('+86', '23800000000')).toBe(false);
    expect(isValidPhone('+86', '1380000000')).toBe(false);
    expect(isValidPhone('+1', '2025550123')).toBe(true);
    expect(isValidPhone('+44', '123')).toBe(false);
    expect(isValidPhone('+1234', '12345678901234')).toBe(false);
    expect(isValidPhone('86', '13800000000')).toBe(false);
  });

  it('邮箱格式', () => {
    expect(isValidEmail('a@b.co')).toBe(true);
    expect(isValidEmail('a@b')).toBe(false);
    expect(isValidEmail(`${'a'.repeat(250)}@b.co`)).toBe(false);
  });

  it('密码：长度、字母加数字、不能等于联系方式', () => {
    expect(passwordProblem('abc12345', 8)).toBeNull();
    expect(passwordProblem('abc1234', 8)).toBe('length');
    expect(passwordProblem(`a1${'b'.repeat(31)}`, 8)).toBe('length');
    expect(passwordProblem('abcdefgh', 8)).toBe('mix');
    expect(passwordProblem('12345678', 8)).toBe('mix');
    expect(passwordProblem('Me1@x.com', 8, ['me1@X.com'])).toBe('sameAsContact');
  });

  it('按业务时区算“今天”和周岁', () => {
    expect(businessToday(new Date('2026-10-31T16:30:00Z'))).toBe('2026-11-01');
    expect(ageOn('2012-11-01', '2026-11-01')).toBe(14);
    expect(ageOn('2012-11-02', '2026-11-01')).toBe(13);
    expect(ageOn('2026-02-30', '2026-11-01')).toBeNull();
    expect(isValidBirthDate('2026-11-02', '2026-11-01')).toBe(false);
    expect(isValidBirthDate('1900-01-01', '2026-11-01')).toBe(false);
  });

  it('只允许站内跳转', () => {
    expect(safeRedirect('/me/security')).toBe('/me/security');
    expect(safeRedirect('//evil.com')).toBe('/me');
    expect(safeRedirect('https://evil.com')).toBe('/me');
    expect(safeRedirect(null, '/')).toBe('/');
  });

  it('脱敏', () => {
    expect(maskPhone('13800001234')).toBe('138****1234');
    expect(maskEmail('alice@example.com')).toBe('a***@example.com');
  });
});
