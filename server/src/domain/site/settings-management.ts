import { Principal } from '../auth/sessions';
import { Injectable, Type as ClassType } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { Db } from '../../infra/prisma';
import { Audit, AuditActor } from '../../common/audit';
import { flattenErrors } from '../../common/http';
import { BizException } from '../../common/errors/biz.exception';
import { LText, validateLText } from '../../common/i18n';
import { Prisma } from '../../generated/prisma/client';
import { Jobs } from '../../jobs/jobs';
import { Files } from '../files/files';
import { RichText } from '../content/rich-text';
import { Search } from '../search/search';
import { ExchangeRates } from './fx';
import { LEGACY_SOCIAL_PLATFORMS } from './social';
import { lockConfiguration } from './configuration';
import { SETTING_TYPES, SettingWriteDto, SocialSettingItemDto } from './settings.dto';
import { DEFAULT_SETTINGS } from '../../../prisma/seed/defaults';
import { ContentPresentation } from '../content/presentation';
import { HomeHeroSettingDto } from './home-hero.dto';
import { validateHeroCoordinates } from './home-hero';
const select = { key: true, value: true, version: true, updatedAt: true } as const;
const fail = (field: string, message = 'Invalid setting value'): never => {
  throw new BizException('VALIDATION_FAILED', 400, [{ field: 'value.' + field, message }]);
};
async function validateDto(type: ClassType<object>, value: unknown, path = 'value') {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(path);
  const errors = await validate(plainToInstance(type, value), {
    whitelist: true,
    forbidNonWhitelisted: true,
    validationError: { target: false, value: false },
  });
  if (errors.length) throw new BizException('VALIDATION_FAILED', 400, flattenErrors(errors, path));
}
@Injectable()
export class SettingsManagement {
  constructor(
    private readonly db: Db,
    private readonly audit: Audit,
    private readonly jobs: Jobs,
    private readonly files: Files,
    private readonly rich: RichText,
    private readonly search: Search,
    private readonly fx: ExchangeRates,
    private readonly presentation: ContentPresentation,
  ) {}
  list() {
    return this.db.client.siteSetting.findMany({
      select,
      where: this.fx.enabled ? {} : { key: { not: 'fx.config' } },
      orderBy: { key: 'asc' },
    });
  }
  private async present<T extends { key: string; value: Prisma.JsonValue }>(row: T) {
    if (row.key === 'homeHero' || row.key === 'site.basic') {
      const value = row.value as Record<string, string | null>;
      const ids =
        row.key === 'homeHero' ? [value.imageFileId] : [value.logoFileId, value.faviconFileId];
      const refs = await Promise.all(
        ids.filter(Boolean).map((id) => this.presentation.fileRef(id)),
      );
      return {
        ...row,
        imageUrls: Object.fromEntries(
          refs.flatMap((file) => (file?.url ? [[file.id, file.url]] : [])),
        ),
      };
    }
    if (row.key !== 'site.social') return row;
    return {
      ...row,
      imageUrls: await this.files.socialImageUrls(row.value as unknown as SocialSettingItemDto[]),
    };
  }
  async detail(key: string) {
    if (key === 'fx.config' && !this.fx.enabled) throw new BizException('NOT_FOUND');
    const row = await this.db.client.siteSetting.findUnique({ where: { key }, select });
    if (!row) throw new BizException('NOT_FOUND');
    return this.present(row);
  }
  async save(key: string, input: SettingWriteDto, actor: AuditActor, principal?: Principal) {
    if (key === 'fx.config' && !this.fx.enabled) throw new BizException('NOT_FOUND');
    if (key !== 'site.social' && !Object.hasOwn(SETTING_TYPES, key))
      throw new BizException('NOT_FOUND');
    if (key === 'site.social') {
      if (!Array.isArray(input.value) || input.value.length > 48) fail('social');
      const seen = new Set<string>();
      for (const [i, item] of (input.value as SocialSettingItemDto[]).entries()) {
        await validateDto(SocialSettingItemDto, item, 'value.' + i);
        const id = item.id ?? item.platform;
        if (seen.has(id)) fail(i + '.id', 'Duplicate account identifier');
        seen.add(id);
      }
    } else await validateDto(SETTING_TYPES[key as keyof typeof SETTING_TYPES], input.value);
    const saved = await this.db.client.$transaction(
      async (tx) => {
        await lockConfiguration(tx);
        const old = await tx.siteSetting.findUnique({ where: { key } });
        if (!old) throw new BizException('NOT_FOUND');
        if (old.version !== input.version) throw new BizException('VERSION_CONFLICT');
        if (
          key === 'site.social' &&
          input.socialFormat !== 2 &&
          (old.value as unknown as SocialSettingItemDto[]).some(
            (s) =>
              s.placements !== undefined ||
              !!s.iconFileId ||
              !!s.label ||
              (s.id !== undefined && s.id !== s.platform) ||
              !LEGACY_SOCIAL_PLATFORMS.has(s.platform),
          )
        ) {
          throw new BizException('VERSION_CONFLICT', 409, {
            version: old.version,
            reason: 'Reload the current admin to edit social display locations.',
          });
        }

        const value = structuredClone(input.value) as Record<string, unknown>;
        if (key === 'order.config') {
          for (const field of ['bankAccountName', 'bankName', 'bankAccountNumber']) {
            const text = value[field];
            if (typeof text === 'string')
              value[field] = field === 'bankAccountNumber' ? text.replace(/ /g, '') : text.trim();
            if (value.bankTransferEnabled && !value[field]) fail(field);
          }
          if (value.bankAccountNumber && !/^\d{6,34}$/.test(String(value.bankAccountNumber)))
            fail('bankAccountNumber');
        }
        const locales = await tx.locale.findMany();
        const textFields: Record<string, string[]> = {
          'site.basic': ['name'],
          'site.contact': ['address'],
          'site.seo': ['title', 'description', 'keywords'],
          'order.config': ['paymentInstructions'],
          'registration.config': ['paymentInstructions'],
        };
        for (const field of textFields[key] ?? []) {
          validateLText(value[field], locales, key === 'site.basic', 'value.' + field);
          if (field === 'paymentInstructions')
            value[field] = this.rich.localized(value[field] as LText);
        }
        const file = async (id: unknown, purpose: 'CONTENT_IMAGE' | 'QR_CODE') => {
          if (typeof id !== 'string' || id.length !== 26) fail('fileId');
          const row = await this.files.reference(
            tx,
            principal ?? { id: actor.adminId, typ: 'admin', sessionId: '', permissions: [] },
            id as string,
            [purpose],
            key === 'homeHero'
              ? [String((old.value as Record<string, unknown>).imageFileId)]
              : key === 'site.social'
                ? (old.value as unknown as SocialSettingItemDto[]).flatMap((item) =>
                    [item.qrFileId, item.iconFileId].filter((id): id is string => !!id),
                  )
                : [],
          );
          if (row.bucket !== 'PUBLIC' || !row.mime.startsWith('image/')) fail('fileId');
          return row.id;
        };
        const url = (v: unknown, field: string) => {
          if (v === '') return;
          try {
            const u = new URL(v as string);
            if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) fail(field);
          } catch {
            fail(field, 'Use an absolute http(s) URL');
          }
        };
        if (key === 'site.basic')
          for (const field of ['logoFileId', 'faviconFileId']) {
            if (value[field] !== null) value[field] = await file(value[field], 'CONTENT_IMAGE');
          }
        if (key === 'homeHero') {
          const hero = value as unknown as HomeHeroSettingDto;
          validateHeroCoordinates(hero);
          validateLText(hero.caption, locales, false, 'value.caption');
          if (hero.imageFileId !== null) {
            await file(hero.imageFileId, 'CONTENT_IMAGE');
            const image = await tx.file.findUniqueOrThrow({ where: { id: hero.imageFileId } });
            if (image.width !== hero.width || image.height !== hero.height)
              fail('width', 'Use the uploaded image pixel dimensions');
          }
        }
        if (key === 'site.social')
          for (const [i, item] of (value as unknown as SocialSettingItemDto[]).entries()) {
            item.id ??= item.platform;
            for (const key of ['label', 'accountName', 'url'] as const) {
              if (item[key] !== undefined) {
                const trimmed = item[key]!.trim();
                if (trimmed) item[key] = trimmed;
                else delete item[key];
              }
            }
            if (item.url) url(item.url, i + '.url');
            if (item.qrFileId) item.qrFileId = await file(item.qrFileId, 'QR_CODE');
            if (item.iconFileId) item.iconFileId = await file(item.iconFileId, 'CONTENT_IMAGE');
            if (item.enabled && !item.accountName && !item.url && !item.qrFileId)
              fail(i + '.accountName', 'Enabled profiles require an account name, URL or QR image');
            if (item.enabled && item.platform === 'CUSTOM' && !item.label)
              fail(i + '.label', 'Name the custom platform');
            if (item.enabled && item.placements?.length === 0)
              fail(i + '.placements', 'Choose at least one display location');
          }
        if (key === 'site.icp') for (const f of ['icpUrl', 'policeUrl']) url(value[f], f);
        if (key === 'auth.policy') {
          const codes = value.allowedSmsCallingCodes;
          if (
            codes !== '*' &&
            (!Array.isArray(codes) ||
              codes.length > 300 ||
              codes.some((c) => typeof c !== 'string' || !/^\+[1-9]\d{0,3}$/.test(c)) ||
              new Set(codes).size !== codes.length)
          )
            fail('allowedSmsCallingCodes');
        }
        if (key === 'i18n.config') {
          const chosen = locales.find((l) => l.code === value.defaultLocale && l.enabled);
          if (!chosen) throw new BizException('LOCALE_NOT_SUPPORTED');
          for (const code of value.legalBindingLocales as string[])
            if (!locales.some((l) => l.code === code && l.enabled))
              throw new BizException('LOCALE_NOT_SUPPORTED');
          if (Number(value.maxCharsPerTask) > Number(value.dailyCharLimit)) fail('maxCharsPerTask');
          await tx.locale.updateMany({
            where: { isDefault: true, code: { not: chosen.code } },
            data: { isDefault: false },
          });
          await tx.locale.update({ where: { code: chosen.code }, data: { isDefault: true } });
        }
        if (key === 'fx.config') {
          await tx.$executeRaw`INSERT INTO sequences (name,value,created_at,updated_at) VALUES ('fx-write',0,NOW(3),NOW(3)) ON DUPLICATE KEY UPDATE value=value`;
          if (value.locked) {
            const manual = await tx.exchangeRateSnapshot.findFirst({
              where: { isManual: true },
              orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            });
            if (!manual) fail('locked', 'Create a manual snapshot before locking');
            await this.fx.validate(manual!.rates as Record<string, string>, tx);
          }
        }
        if (key === 'membership.config') {
          const code = String(value.defaultLevelCode);
          await tx.$queryRaw`SELECT id FROM membership_levels WHERE code=${code} FOR UPDATE`;
          const level = await tx.membershipLevel.findFirst({
            where: { code, enabled: true, deletedAt: null },
          });
          if (!level) fail('defaultLevelCode');
          value.defaultLevelCode = level!.code;
        }
        if (key === 'upload.limits') {
          const defaults = DEFAULT_SETTINGS[key] as Record<
            string,
            { bucket: string; mime: string[] }
          >;
          for (const [purpose, raw] of Object.entries(value)) {
            const limit = raw as { bucket: string; mime: string[] };
            if (
              limit.bucket !== defaults[purpose].bucket ||
              limit.mime.some((m) => !defaults[purpose].mime.includes(m))
            )
              fail(purpose, 'Bucket and supported MIME types must match the upload purpose');
          }
        }
        if (key === 'notification.config') {
          const channels = value.channels as Record<string, unknown>;
          const known = (DEFAULT_SETTINGS[key] as { channels: Record<string, string[]> }).channels;
          if (Object.keys(channels).length !== Object.keys(known).length)
            fail('channels', 'Supply all notification keys');
          for (const [k, v] of Object.entries(channels))
            if (
              !Object.hasOwn(known, k) ||
              !Array.isArray(v) ||
              v.some((c) => !['EMAIL', 'INBOX', 'SMS'].includes(c)) ||
              new Set(v).size !== v.length
            )
              fail('channels.' + k);
          const mapping = value.smsLocaleByCallingCode as Record<string, string>;
          if (!mapping['*']) fail('smsLocaleByCallingCode', 'A fallback locale is required');
          for (const [code, locale] of Object.entries(mapping))
            if (
              (code !== '*' && !/^\+[1-9]\d{0,3}$/.test(code)) ||
              !locales.some((l) => l.code === locale && l.enabled)
            )
              fail('smsLocaleByCallingCode');
        }
        const row = await tx.siteSetting.update({
          where: { key },
          data: {
            value: value as Prisma.InputJsonValue,
            version: { increment: 1 },
            updatedBy: actor.adminId,
          },
          select,
        });
        await this.audit.write(
          {
            ...actor,
            action: 'setting.update',
            resourceType: 'site_settings',
            resourceId: key,
            before: old,
            after: row,
          },
          tx,
        );
        return row;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    await this.jobs.revalidate([
      'site',
      'home',
      'fx',
      'events',
      'products',
      'articles',
      'pages',
      'experts',
      'about',
      'customer-services',
    ]);
    if (key === 'i18n.config') await this.search.requestRebuild();
    if (key === 'fx.config') await this.fx.reschedule();
    return this.present(saved);
  }
}
