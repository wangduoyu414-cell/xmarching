import { seedOfficialArchive } from './official-archive';
import { demoEnabled, seedDemo } from './demo';
import { MOCK_RATES } from '../../src/infra/providers';
import { createRequire } from 'node:module';
import 'dotenv/config';
import { ulid } from 'ulid';
import argon2 from 'argon2';
import iso from 'i18n-iso-countries';
import world from 'world-countries';
import { countries } from 'countries-list';
import { createPrisma } from '../../src/infra/prisma';
import type { PrismaClient } from '../../src/generated/prisma/client';
import { DEFAULT_SETTINGS, LOCALES } from './defaults';
import { seedAccountFoundation } from './account-foundation';
import { ROLES } from './roles';

export async function seed(db: PrismaClient) {
  const demo = demoEnabled(),
    publicContent = process.env.SEED_PUBLIC_CONTENT === 'true';
  if (
    publicContent &&
    (demo ||
      (await db.event.findFirst({ where: { slug: 'demo-future-online-demo' } })) ||
      (await db.pageVersion.findFirst({
        where: { changeNote: '待法务审核 / Pending legal review' },
      })))
  ) {
    throw new Error('Public content requires a separate database without demonstration fixtures');
  }
  const username = process.env.ADMIN_BOOTSTRAP_USERNAME,
    password = process.env.ADMIN_BOOTSTRAP_PASSWORD;
  if (
    !username ||
    !/^[A-Za-z0-9_]{4,50}$/.test(username) ||
    !password ||
    !/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)[\s\S]{10,64}$/.test(password) ||
    password.toLowerCase() === username.toLowerCase()
  )
    throw new Error('Valid ADMIN_BOOTSTRAP_USERNAME and strong ADMIN_BOOTSTRAP_PASSWORD required');
  for (const [i, [code, nativeName, englishName, defaultCurrency]] of LOCALES.entries())
    await db.locale.upsert({
      where: { code },
      update: {},
      create: {
        code,
        nativeName,
        englishName,
        defaultCurrency,
        enabled: i < 8,
        isDefault: code === 'zh-CN',
        fallbackChain:
          code === 'zh-CN'
            ? ['en']
            : code === 'en'
              ? ['zh-CN']
              : code === 'zh-TW'
                ? ['zh-CN', 'en']
                : ['en', 'zh-CN'],
        direction: 'LTR',
        sort: i,
      },
    });
  // Shared discipline dictionary: Hall of Fame specialties, and (track = true) the rows of the
  // online course grid. MARCHING sorts first as the foundation course.
  const specialties = [
    ['MARCHING', '行进', 'Marching', true],
    ['PERCUSSION', '打击乐', 'Percussion', true],
    ['BRASS_WOODWIND', '铜管与木管', 'Brass and woodwind', false],
    ['VISUAL', '视觉', 'Visual', false],
    ['COLOR_GUARD', '旗舞', 'Color guard', true],
    ['DRILL_DESIGN', '行进编导', 'Marching choreography', true],
    ['MUSIC_ARRANGING', '音乐编配', 'Music arranging', false],
    ['CONDUCTING', '行进指挥', 'Marching conducting', false],
    ['JUDGING', '裁判', 'Judging', false],
  ] as const;
  for (const [sort, [code, zh, en, track]] of specialties.entries())
    await db.expertSpecialty.upsert({
      where: { code },
      update: {},
      create: { code, name: { 'zh-CN': zh, en }, enabled: true, sort: sort - 1, track },
    });
  const currencyRows = [
    ['CNY', '¥', '人民币', 'Chinese Yuan'],
    ['USD', '$', '美元', 'US Dollar'],
    ['EUR', '€', '欧元', 'Euro'],
    ['JPY', '¥', '日元', 'Japanese Yen'],
    ['KRW', '₩', '韩元', 'South Korean Won'],
    ['TWD', 'NT$', '新台币', 'New Taiwan Dollar'],
    ['HKD', 'HK$', '港元', 'Hong Kong Dollar'],
    ['GBP', '£', '英镑', 'Pound Sterling'],
    ['THB', '฿', '泰铢', 'Thai Baht'],
    ['IDR', 'Rp', '印尼盾', 'Indonesian Rupiah'],
    ['SGD', 'S$', '新加坡元', 'Singapore Dollar'],
    ['AUD', 'A$', '澳元', 'Australian Dollar'],
    ['CAD', 'C$', '加元', 'Canadian Dollar'],
  ];
  for (const [i, [code, symbol, zh, en]] of currencyRows.entries()) {
    const names = Object.fromEntries(
      LOCALES.map(([locale]) => [
        locale,
        new Intl.DisplayNames([locale], { type: 'currency' }).of(code) ?? en,
      ]),
    );
    names['zh-CN'] = zh;
    names.en = en;
    const existing = await db.currency.findUnique({ where: { code } });
    await db.currency.upsert({
      where: { code },
      update: { name: { ...names, ...((existing?.name ?? {}) as Record<string, string>) } },
      create: {
        code,
        symbol,
        name: names,
        exponent: ['JPY', 'KRW'].includes(code) ? 0 : 2,
        roundingUnit: code === 'CNY' ? 1 : code === 'JPY' ? 10 : 100,
        enabled: i < 8,
        sort: i,
      },
    });
  }
  for (const code of LOCALES.map((l) => l[0]))
    iso.registerLocale(
      createRequire(__filename)(
        `i18n-iso-countries/langs/${code.startsWith('zh') ? 'zh' : code}.json`,
      ),
    );
  const overrides: Record<string, string[]> = {
    'zh-CN': ['中国台湾', '中国香港', '中国澳门'],
    'zh-TW': ['中國臺灣', '中國香港', '中國澳門'],
    en: ['Taiwan, China', 'Hong Kong, China', 'Macao, China'],
    ja: ['中国台湾', '中国香港', '中国マカオ'],
    ko: ['중국 대만', '중국 홍콩', '중국 마카오'],
    es: ['Taiwán, China', 'Hong Kong, China', 'Macao, China'],
    fr: ['Taïwan, Chine', 'Hong Kong, Chine', 'Macao, Chine'],
    de: ['Taiwan, China', 'Hongkong, China', 'Macau, China'],
    ru: ['Тайвань, Китай', 'Гонконг, Китай', 'Макао, Китай'],
    pt: ['Taiwan, China', 'Hong Kong, China', 'Macau, China'],
    it: ['Taiwan, Cina', 'Hong Kong, Cina', 'Macao, Cina'],
    nl: ['Taiwan, China', 'Hongkong, China', 'Macau, China'],
    th: ['ไต้หวัน จีน', 'ฮ่องกง จีน', 'มาเก๊า จีน'],
    id: ['Taiwan, Tiongkok', 'Hong Kong, Tiongkok', 'Makau, Tiongkok'],
  };
  const all = iso.getAlpha2Codes();
  for (const code of Object.keys(all).filter((code) => code !== 'XK')) {
    const geo = world.find((c) => c.cca2 === code);
    if (!geo) throw new Error(`Missing geography for ${code}`);
    const country = countries[code as keyof typeof countries];
    const phone = country?.phone[0];

    const name = Object.fromEntries(
      LOCALES.map(([locale]) => {
        const i = ['TW', 'HK', 'MO'].indexOf(code);
        return [
          locale,
          i >= 0
            ? overrides[locale][i]
            : (locale === 'zh-TW'
                ? new Intl.DisplayNames(['zh-Hant'], { type: 'region' }).of(code)
                : iso.getName(code, locale.startsWith('zh') ? 'zh' : locale)) ||
              iso.getName(code, 'en')!,
        ];
      }),
    );
    await db.country.upsert({
      where: { code },
      update: {},
      create: {
        code,
        name,
        callingCode: phone ? '+' + phone : '',
        lat: geo.latlng[0],
        lng: geo.latlng[1],
        enabled: true,
        sort: code === 'CN' ? 0 : 1,
      },
    });
  }
  for (const role of ROLES)
    await db.role.upsert({
      where: { code: role.code },
      update: {},
      create: { id: ulid(), ...role, builtIn: true },
    });
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS))
    await db.siteSetting.upsert({ where: { key }, update: {}, create: { key, value, version: 0 } });
  await db.$transaction(async (tx) => {
    if (await tx.admin.findUnique({ where: { username } })) return;
    const id = ulid();
    const role = await tx.role.findUniqueOrThrow({ where: { code: 'SUPER_ADMIN' } });
    await tx.admin.create({
      data: {
        id,
        username,
        passwordHash: await argon2.hash(password, { type: argon2.argon2id }),
        displayName: 'Administrator',
        status: 'ACTIVE',
        totpEnabled: false,
        mustChangePassword: true,
      },
    });
    await tx.adminRole.create({ data: { adminId: id, roleId: role.id } });
  });
  const admin = await db.admin.findUniqueOrThrow({ where: { username } });
  await seedAccountFoundation(db, admin.id);
  if (process.env.NODE_ENV !== 'production' && !(await db.exchangeRateSnapshot.findFirst()))
    await db.exchangeRateSnapshot.create({
      data: {
        id: ulid(),
        base: 'CNY',
        rates: MOCK_RATES,
        source: 'MOCK',
        asOf: new Date(),
        isManual: false,
      },
    });
  for (const [sort, [code, zh, en]] of [
    ['NEWS', '新闻', 'News'],
    ['ANNOUNCEMENT', '公告', 'Announcements'],
    ['TRAINING', '培训信息', 'Training'],
    ['STUDY_TOUR', '研学活动', 'Study Tours'],
  ].entries()) {
    const learning = code === 'TRAINING' || code === 'STUDY_TOUR';
    await db.articleCategory.upsert({
      where: { code },
      update: {},
      create: {
        code,
        name: { 'zh-CN': zh, en },
        channel: learning ? 'LEARNING' : 'NEWS',
        customerServiceScene: learning ? 'TRAINING' : 'GENERAL',
        showAutoReply: learning,
        enabled: true,
        sort,
      },
    });
  }
  for (const [term, en] of [
    ['行进乐团', 'marching band'],
    ['鼓号队', 'drum corps'],
    ['旗队', 'color guard'],
    ['行进编排', 'drill design'],
    ['打击乐', 'percussion'],
    ['管乐', 'brass and woodwinds'],
    ['视觉', 'visual'],
    ['评审', 'judge'],
    ['名人堂', 'Hall of Fame'],
    ['赛季', 'season'],
  ])
    await db.glossaryTerm.upsert({
      where: { sourceLocale_term: { sourceLocale: 'zh-CN', term } },
      update: {},
      create: { id: ulid(), sourceLocale: 'zh-CN', term, translations: { en }, enabled: true },
    });
  await db.membershipLevel.upsert({
    where: { code: 'REGULAR' },
    update: {},
    create: {
      id: ulid(),
      code: 'REGULAR',
      name: { 'zh-CN': '普通会员', en: 'Standard Member' },
      description: { 'zh-CN': '普通会员', en: 'Standard membership' },
      registrationDiscountRate: publicContent ? '1.000' : '0.850',
      validityMonths: 12,
      requiresReview: true,
      enabled: true,
      createdBy: admin.id,
      updatedBy: admin.id,
    },
  });
  if (publicContent) await seedOfficialArchive(db, admin.id);
  if (demo) await seedDemo(db, admin.id);
}
if (require.main === module) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL required');
  const db = createPrisma(url);
  seed(db)
    .then(() => process.stdout.write('Foundation seed completed\n'))
    .catch((e) => {
      process.stderr.write(String(e) + '\n');
      process.exitCode = 1;
    })
    .finally(() => db.$disconnect());
}
