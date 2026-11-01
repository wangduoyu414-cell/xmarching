import { Injectable } from '@nestjs/common';
import Decimal from 'decimal.js';
import { Db } from '../../infra/prisma';
import { Prisma } from '../../generated/prisma/client';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { LText, validateLText } from '../../common/i18n';
import { pageResult, parseSort } from '../../common/pagination';
import { Jobs } from '../../jobs/jobs';
import { Search } from '../search/search';
import { manualTranslationMeta, translationStatus } from '../content/translation-meta';
import { TRANSLATABLE } from '../content/translation-store';
import { EnabledCatalogQueryDto } from '../content/catalog.dto';
import { lockConfiguration, changeDefaultLocale } from './configuration';
import {
  LocaleInputDto,
  LocalePatchDto,
  CurrencyInputDto,
  CurrencyPatchDto,
  CountryInputDto,
  CountryPatchDto,
} from './dictionaries.dto';
const models = { locales: 'locale', currencies: 'currency', countries: 'country' } as const;
type Kind = keyof typeof models;
type Row = {
  code: string;
  enabled: boolean;
  sort: number;
  createdAt: Date;
  updatedAt: Date;
  [key: string]: unknown;
};
// Only the three dictionary delegates and DTO-validated fields cross this boundary.
interface Delegate {
  findUnique(args: object): Promise<Row | null>;
  findMany(args: object): Promise<Row[]>;
  count(args: object): Promise<number>;
  create(args: object): Promise<Row>;
  update(args: object): Promise<Row>;
  delete(args: object): Promise<Row>;
}
const model = (tx: Prisma.TransactionClient, kind: Kind) => tx[models[kind]] as unknown as Delegate;
const fail = (field: string, message: string): never => {
  throw new BizException('VALIDATION_FAILED', 400, [{ field, message }]);
};
@Injectable()
export class Dictionaries {
  constructor(
    private readonly db: Db,
    private readonly audit: Audit,
    private readonly jobs: Jobs,
    private readonly search: Search,
  ) {}
  private async view(kind: Kind, row: Row) {
    if (kind === 'locales') return row;
    return {
      ...row,
      ...(kind === 'countries' ? { lat: Number(row.lat), lng: Number(row.lng) } : {}),
      translationStatus: translationStatus(
        [row.name],
        row.translationMeta,
        await this.db.client.locale.findMany(),
      ),
    };
  }
  async list(kind: Kind, q: EnabledCatalogQueryDto) {
    const locale = await this.db.client.locale.findFirstOrThrow({ where: { isDefault: true } });
    const where = {
      enabled: q.enabled,
      ...(q.q
        ? {
            OR:
              kind === 'locales'
                ? [{ nativeName: { contains: q.q } }, { englishName: { contains: q.q } }]
                : [
                    { name: { path: `$."${locale.code}"`, string_contains: q.q } },
                    { name: { path: '$.en', string_contains: q.q } },
                  ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      model(this.db.client, kind).findMany({
        where,
        orderBy: parseSort(q.sort, kind === 'countries' ? ['sort', 'code'] : ['sort'], 'sort'),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      model(this.db.client, kind).count({ where }),
    ]);
    return pageResult(await Promise.all(rows.map((r) => this.view(kind, r))), total, q);
  }
  async detail(kind: Kind, code: string) {
    const row = await model(this.db.client, kind).findUnique({ where: { code } });
    if (!row) throw new BizException('NOT_FOUND');
    return this.view(kind, row);
  }
  private async changed(kind: Kind) {
    await this.jobs.revalidate([
      'site',
      'home',
      'fx',
      'events',
      'products',
      'articles',
      'pages',
      'about',
      'experts',
      'customer-services',
      'search',
    ]);
    if (kind === 'locales') await this.search.requestRebuild();
  }
  async save(
    kind: Kind,
    input:
      | LocaleInputDto
      | LocalePatchDto
      | CurrencyInputDto
      | CurrencyPatchDto
      | CountryInputDto
      | CountryPatchDto,
    actor: AuditActor,
    code?: string,
  ) {
    let row: Row;
    try {
      row = await this.db.client.$transaction(
        async (tx) => {
          await lockConfiguration(tx);
          const old = code ? await model(tx, kind).findUnique({ where: { code } }) : null;
          if (code && !old) throw new BizException('NOT_FOUND');
          const data = { ...input } as Record<string, unknown>,
            next = { sort: 0, ...old, ...input } as Row;
          const locales = await tx.locale.findMany();
          if (kind === 'locales') {
            const lc = next as unknown as LocaleInputDto;
            try {
              if (Intl.getCanonicalLocales(lc.code)[0] !== lc.code)
                fail('code', 'Use the canonical BCP 47 language code');
            } catch {
              fail('code', 'Invalid BCP 47 language code');
            }
            if (old?.isDefault && (!lc.enabled || !lc.isDefault))
              throw new BizException('INVALID_STATE_TRANSITION');
            if (lc.isDefault && !lc.enabled) fail('enabled', 'The default locale must be enabled');
            for (const target of lc.fallbackChain)
              if (target === lc.code || !locales.some((l) => l.code === target))
                fail('fallbackChain', 'Use other existing locales');
            const currency = await tx.currency.findUnique({ where: { code: lc.defaultCurrency } });
            if (!currency || (lc.enabled && !currency.enabled))
              throw new BizException('CURRENCY_NOT_SUPPORTED');
            if (!lc.enabled) {
              const config = (
                await tx.siteSetting.findUniqueOrThrow({ where: { key: 'i18n.config' } })
              ).value as { legalBindingLocales: string[] };
              const notification = (
                await tx.siteSetting.findUniqueOrThrow({ where: { key: 'notification.config' } })
              ).value as { smsLocaleByCallingCode: Record<string, string> };
              if (
                config.legalBindingLocales.includes(lc.code) ||
                Object.values(notification.smsLocaleByCallingCode).includes(lc.code)
              )
                fail('enabled', 'Update legal and notification locale settings first');
            }
          } else {
            if (data.name !== undefined) validateLText(data.name, locales);
            const name = { ...((old?.name ?? {}) as LText), ...(data.name as LText | undefined) };
            validateLText(name, locales, true, 'name');
            data.name = name;
            data.translationMeta = manualTranslationMeta(
              { name: old?.name },
              { name },
              ['name'],
              old?.translationMeta,
              locales,
            );
            if (kind === 'currencies') {
              const c = next as unknown as CurrencyInputDto;
              if (c.code === 'CNY' && (!c.enabled || c.exponent !== 2 || c.roundingUnit !== 1))
                throw new BizException('INVALID_STATE_TRANSITION');
              if (!c.enabled && locales.some((l) => l.enabled && l.defaultCurrency === c.code))
                fail('enabled', 'Update locale default currencies first');
              await tx.$executeRaw`INSERT INTO sequences (name,value,created_at,updated_at) VALUES ('fx-write',0,NOW(3),NOW(3)) ON DUPLICATE KEY UPDATE value=value`;
              if (c.enabled && c.code !== 'CNY') {
                const fx = (await tx.siteSetting.findUniqueOrThrow({ where: { key: 'fx.config' } }))
                  .value as { locked: boolean };
                const snapshot = await tx.exchangeRateSnapshot.findFirst({
                  where: fx.locked ? { isManual: true } : {},
                  orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
                });
                const rate = (snapshot?.rates as Record<string, string> | undefined)?.[c.code];
                if (!rate && fx.locked)
                  fail(
                    'enabled',
                    'Create a rate snapshot containing this currency before enabling it',
                  );
                if (
                  rate &&
                  new Decimal(rate)
                    .mul(2147483647)
                    .div(100)
                    .mul(new Decimal(10).pow(c.exponent))
                    .plus(c.roundingUnit)
                    .gt(Number.MAX_SAFE_INTEGER)
                )
                  fail('exponent', 'The current rate exceeds the supported monetary range');
              }
            }
          }
          const saved = old
            ? await model(tx, kind).update({ where: { code: old.code }, data })
            : await model(tx, kind).create({ data });
          if (kind === 'locales' && saved.isDefault)
            await changeDefaultLocale(tx, saved.code, actor, this.audit);
          await this.audit.write(
            {
              ...actor,
              action: kind + (old ? '.update' : '.create'),
              resourceType: kind,
              resourceId: saved.code,
              before: old ?? undefined,
              after: saved,
            },
            tx,
          );
          return saved;
        },
        { isolationLevel: 'ReadCommitted' },
      );
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') fail('code', 'Code already exists');
      throw e;
    }
    await this.changed(kind);
    return this.view(kind, row);
  }
  async sort(kind: Kind, items: { id: string; sort: number }[], actor: AuditActor) {
    await this.db.client.$transaction(async (tx) => {
      await lockConfiguration(tx);
      for (const item of items) {
        if (!(await model(tx, kind).findUnique({ where: { code: item.id } })))
          throw new BizException('NOT_FOUND');
        if (item.sort < -2147483648 || item.sort > 2147483647)
          fail('sort', 'Sort is outside the supported range');
        await model(tx, kind).update({ where: { code: item.id }, data: { sort: item.sort } });
      }
      await this.audit.write(
        { ...actor, action: kind + '.sort', resourceType: kind, after: { items } },
        tx,
      );
    });
    await this.changed(kind);
  }
  async remove(kind: 'locales' | 'currencies', code: string, actor: AuditActor) {
    await this.db.client.$transaction(
      async (tx) => {
        await lockConfiguration(tx);
        const row = await model(tx, kind).findUnique({ where: { code } });
        if (!row) throw new BizException('NOT_FOUND');
        if (row.enabled || row.isDefault || row.code === 'CNY')
          throw new BizException('INVALID_STATE_TRANSITION');
        const used = () => {
          throw new BizException('INVALID_STATE_TRANSITION', 422, [
            { field: 'code', message: 'Dictionary entry is referenced; keep it disabled' },
          ]);
        };
        if (kind === 'currencies') {
          if (
            (await tx.locale.count({ where: { defaultCurrency: row.code } })) ||
            (await tx.user.count({ where: { currency: row.code } })) ||
            (await tx.exchangeRateSnapshot.count({
              where: { rates: { path: `$."${row.code}"`, not: Prisma.AnyNull } },
            }))
          )
            used();
          if (
            (await tx.event.count({
              where: { priceOverrides: { path: `$."${row.code}"`, not: Prisma.AnyNull } },
            })) ||
            (await tx.productSku.count({
              where: { priceOverrides: { path: `$."${row.code}"`, not: Prisma.AnyNull } },
            })) ||
            (await tx.order.count({
              where: { OR: [{ displayCurrency: row.code }, { paidCurrency: row.code }] },
            })) ||
            (await tx.registration.count({
              where: {
                OR: [
                  { paidCurrency: row.code },
                  { quote: { path: '$.displayCurrency', equals: row.code } },
                  { quote: { path: '$.display.currency', equals: row.code } },
                ],
              },
            }))
          )
            used();
          if (
            (
              await tx.$queryRaw<
                { found: number }[]
              >`SELECT 1 AS found FROM events WHERE JSON_CONTAINS_PATH(divisions,'one',${'$[*].priceOverrides."' + row.code + '"'}) LIMIT 1`
            ).length
          )
            used();
        } else {
          if (
            (await tx.locale.count({ where: { fallbackChain: { array_contains: [row.code] } } })) ||
            (await tx.user.count({ where: { locale: row.code } })) ||
            (await tx.notificationTemplate.count({ where: { locale: row.code } })) ||
            (await tx.glossaryTerm.count({ where: { sourceLocale: row.code } }))
          )
            used();
          for (const table of [
            'consents',
            'registrations',
            'orders',
            'messages',
            'newsletter_subscribers',
            'notification_deliveries',
          ]) {
            if (
              (
                await tx.$queryRawUnsafe<{ found: number }[]>(
                  `SELECT 1 AS found FROM \`${table}\` WHERE locale=? LIMIT 1`,
                  row.code,
                )
              ).length
            )
              used();
          }
          if (
            (await tx.translationTask.count({
              where: {
                OR: [{ sourceLocale: row.code }, { targetLocales: { array_contains: [row.code] } }],
              },
            })) ||
            (await tx.customerService.count({
              where: { languages: { array_contains: [row.code] } },
            }))
          )
            used();
          for (const [table, column] of [
            ['files', 'alt'],
            ['page_versions', 'title'],
            ['page_versions', 'content'],
            ['event_schedule_items', 'title'],
            ['event_schedule_items', 'description'],
            ['event_media', 'caption'],
            ['banners', 'image_pc'],
            ['banners', 'image_mobile'],
            ['order_items', 'product_name'],
            ['order_items', 'spec_text'],
            ['glossary_terms', 'translations'],
          ]) {
            if (
              (
                await tx.$queryRawUnsafe<{ found: number }[]>(
                  `SELECT 1 AS found FROM \`${table}\` WHERE JSON_CONTAINS_PATH(\`${column}\`, 'one', ?) LIMIT 1`,
                  '$**."' + row.code + '"',
                )
              ).length
            )
              used();
          }
          // LText keys can remain in historical content even when a language is disabled.
          // Fixed registry names become SQL identifiers; all user values remain parameters.
          for (const def of Object.values(TRANSLATABLE)) {
            const columns = [...new Set(def.fields.map((f) => f.split(/[.[]/)[0]))];
            for (const field of columns) {
              const column = field.replace(/[A-Z]/g, (m) => '_' + m.toLowerCase());
              const rows = await tx.$queryRawUnsafe<{ found: number }[]>(
                `SELECT 1 AS found FROM \`${def.table}\` WHERE JSON_CONTAINS_PATH(\`${column}\`, 'one', ?) LIMIT 1`,
                '$**."' + row.code + '"',
              );
              if (rows.length) used();
            }
          }
          const settings = await tx.$queryRaw<
            { found: number }[]
          >`SELECT 1 AS found FROM site_settings WHERE JSON_CONTAINS_PATH(value,'one',${'$**."' + row.code + '"'}) OR JSON_SEARCH(value,'one',${row.code}) IS NOT NULL LIMIT 1`;
          if (settings.length) used();
        }
        await model(tx, kind).delete({ where: { code: row.code } });
        await this.audit.write(
          {
            ...actor,
            action: kind + '.delete',
            resourceType: kind,
            resourceId: row.code,
            before: row,
          },
          tx,
        );
      },
      { isolationLevel: 'ReadCommitted', timeout: 15000 },
    );
    await this.changed(kind);
  }
}
