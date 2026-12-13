import { plainToInstance, Type } from 'class-transformer';
import { IsString, ValidateNested, validate } from 'class-validator';
import { randomUUID } from 'node:crypto';
import { requestLocale, resolveText, Locale } from '../src/common/i18n';
import { priceView } from '../src/common/money';
import { flattenErrors } from '../src/common/http';
import { redact } from '../src/common/logging';
import { canonical } from '../src/common/redis-tools';
import { parseSort } from '../src/common/pagination';
import { validateEnv, Env } from '../src/config/env';
import { encrypt, decrypt } from '../src/common/crypto';
import { testEnv } from './env';
import { LOCALES, DEFAULT_SETTINGS } from '../prisma/seed/defaults';
import { ROLES } from '../prisma/seed/roles';
const locales: Locale[] = LOCALES.map(([code], i) => ({
  code,
  enabled: i < 8,
  isDefault: i === 0,
  fallbackChain: code === 'zh-TW' ? ['zh-CN', 'en'] : ['en', 'zh-CN'],
}));
describe('P0 foundation', () => {
  test.each([
    [19900, 2800],
    [89900, 12500],
    [7900, 1100],
    [35900, 5000],
    [12900, 1800],
    [49900, 6900],
  ])('A0-7 USD %i -> %i', (base, usd) => {
    const p = priceView(
      base,
      null,
      [{ code: 'USD', enabled: true, exponent: 2, roundingUnit: 100 }],
      { USD: '0.138888888888888888888888888888' },
      new Date(0),
    );
    expect(p.display.USD).toBe(usd);
  });
  test('A0-7 JPY, KRW half up, fixed USD', () => {
    const currencies = [
      { code: 'JPY', enabled: true, exponent: 0, roundingUnit: 10 },
      { code: 'KRW', enabled: true, exponent: 0, roundingUnit: 100 },
      { code: 'USD', enabled: true, exponent: 2, roundingUnit: 100 },
    ];
    const p = priceView(
      10000,
      null,
      currencies,
      { JPY: '21', KRW: '190.5', USD: '0.13889' },
      new Date(0),
    );
    expect(p.display.JPY).toBe(2100);
    expect(p.display.KRW).toBe(19100);
    expect(priceView(19900, { USD: 2900 }, currencies, { USD: '1' }, new Date(0)).display.USD).toBe(
      2900,
    );
  });
  test.each([
    ['zh-HK', 'zh-TW'],
    ['zh-Hant-HK', 'zh-TW'],
    ['en-GB', 'en'],
    ['pt-BR', 'zh-CN'],
    ['invalid', 'zh-CN'],
  ])('A0-8 %s -> %s', (input, expected) => expect(requestLocale(locales, input)).toBe(expected));
  test('A0-8 weighted header and missing content', () => {
    expect(requestLocale(locales, undefined, 'xx;q=1,en-GB;q=0.8,ja;q=0.9')).toBe('ja');
    expect(resolveText({ 'zh-CN': '中文', en: 'English', 'zh-TW': ' ' }, 'zh-TW', locales)).toEqual(
      { value: '中文', locale: 'zh-CN' },
    );
  });
  test('A0-4 nested validation field path', async () => {
    class Contact {
      @IsString() phone!: string;
    }
    class Input {
      @ValidateNested() @Type(() => Contact) contact!: Contact;
    }
    const errors = await validate(plainToInstance(Input, { contact: { phone: 123 } }));
    expect(flattenErrors(errors)[0].field).toBe('contact.phone');
  });
  test('config fails closed and lists missing variables', () => {
    expect(() => validateEnv({})).toThrow('DATABASE_URL: required');
    expect(() => validateEnv({ ...testEnv(), JWT_ADMIN_SECRET: 'weak' })).toThrow(
      'JWT_ADMIN_SECRET',
    );
    expect(() => validateEnv({ ...testEnv(), NODE_ENV: 'production' })).toThrow('MOCK providers');
    expect(() => validateEnv(testEnv())).not.toThrow();
  });
  test('nested secrets are redacted', () => {
    expect(
      redact({
        password: 'dontlog',
        email: 'alice@example.test',
        nested: { refreshToken: 'secret', idNumberCipher: 'secret', phone: '13812345600' },
      }),
    ).toEqual({
      password: '***',
      email: 'a***@example.test',
      nested: { refreshToken: '***', idNumberCipher: '***', phone: '138******00' },
    });
  });
  test('AES-GCM unique IV and authenticated ciphertext', () => {
    Object.assign(process.env, testEnv());
    const env = new Env();
    const a = encrypt('secret', env),
      b = encrypt('secret', env);
    expect(a).not.toEqual(b);
    expect(decrypt(a, env)).toBe('secret');
    const [v, data] = a.split(':');
    const buf = Buffer.from(data, 'base64');
    buf[buf.length - 1] ^= 1;
    expect(() => decrypt(v + ':' + buf.toString('base64'), env)).toThrow();
  });
  test('sort whitelist rejects SQL fragments', () => {
    expect(parseSort('-createdAt', ['createdAt'])).toEqual([{ createdAt: 'desc' }]);
    expect(() => parseSort('id; DROP TABLE users', ['id'])).toThrow();
  });
  test('canonical idempotency hash is independent of key order', () => {
    expect(canonical({ b: [{ y: 2, x: 1 }], a: 1 })).toBe(canonical({ a: 1, b: [{ x: 1, y: 2 }] }));
    expect(randomUUID()).toMatch(/^[a-f0-9-]{36}$/);
  });
  test('seed configuration: all 24 settings, seven existing roles and two least-privilege editorial roles', () => {
    expect(Object.keys(DEFAULT_SETTINGS)).toHaveLength(24);
    expect(Object.keys(DEFAULT_SETTINGS)).toContain('homeHero');
    expect(ROLES).toHaveLength(9);
    expect(new Set(ROLES.map((role) => role.code))).toEqual(
      new Set([
        'SUPER_ADMIN',
        'CONTENT_EDITOR',
        'EVENT_OPERATOR',
        'SHOP_OPERATOR',
        'FINANCE',
        'MEMBERSHIP_OFFICER',
        'VIEWER',
        'DAILY_EDITOR',
        'DAILY_PUBLISHER',
      ]),
    );
    expect(ROLES.find((role) => role.code === 'DAILY_EDITOR')!.permissions).toEqual([
      'editor:access',
      'article:read',
      'article:content',
      'catalog:content',
      'page:read',
      'page:ABOUT_INTRO:write',
      'event:read',
      'event:content',
      'product:read',
      'product:content',
      'setting:content',
      'file:content',
    ]);
    expect(ROLES.find((role) => role.code === 'DAILY_PUBLISHER')!.permissions).toEqual([
      'editor:access',
      'article:read',
      'article:publish',
      'page:read',
      'page:ABOUT_INTRO:publish',
      'website:publish',
    ]);
    expect(ROLES.find((role) => role.code === 'EVENT_OPERATOR')!.permissions).toEqual(
      expect.arrayContaining(['event:write', 'event:publish', 'registration:process']),
    );
    expect(ROLES.find((role) => role.code === 'SHOP_OPERATOR')!.permissions).toEqual(
      expect.arrayContaining(['product:write', 'inventory:adjust', 'order:process']),
    );
    expect(ROLES.find((role) => role.code === 'CONTENT_EDITOR')!.permissions).toEqual(
      expect.arrayContaining(['article:write', 'article:publish', 'page:write']),
    );
    for (const r of ROLES.filter((r) => r.code !== 'SUPER_ADMIN'))
      expect(r.permissions).not.toContain('admin:manage');
  });
});
