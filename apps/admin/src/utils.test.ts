import { describe, expect, it } from 'vitest';
import { ADMIN_PASSWORD_PATTERN, generatePassword, toFieldErrors } from './utils';

describe('generatePassword', () => {
  it('总是满足后端的管理员密码规则', () => {
    for (let i = 0; i < 200; i++) expect(generatePassword()).toMatch(ADMIN_PASSWORD_PATTERN);
  });
});

describe('ADMIN_PASSWORD_PATTERN', () => {
  it.each([
    ['Abcdefghi1', true],
    ['abcdefghi1', false],
    ['ABCDEFGHI1', false],
    ['Abcdefghij', false],
    ['Abc1', false],
    [`A1${'a'.repeat(62)}`, true],
    [`A1${'a'.repeat(63)}`, false],
  ])('%s → %s', (value, ok) => {
    expect(ADMIN_PASSWORD_PATTERN.test(value)).toBe(ok);
  });
});

describe('toFieldErrors', () => {
  it('把嵌套字段路径转成表单字段名，并合并同一字段的多条错误', () => {
    expect(
      toFieldErrors([
        { field: 'contact.phone', message: 'a' },
        { field: 'contact.phone', message: 'b' },
        { field: 'items.0.qty', message: 'c' },
      ]),
    ).toEqual([
      { name: ['contact', 'phone'], errors: ['a', 'b'] },
      { name: ['items', 0, 'qty'], errors: ['c'] },
    ]);
  });

  it('忽略不是数组或格式不对的 details', () => {
    expect(toFieldErrors(undefined)).toEqual([]);
    expect(toFieldErrors([{ field: 1 }, null])).toEqual([]);
  });
});
