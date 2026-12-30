import { oauthAvailable } from '../../config/oauth';
import { ApiDataResponse } from '../../common/openapi';
import { CountryDto, HealthDto, SiteConfigDto } from '../../domain/site/response.dto';
import { Controller, Get, Injectable, Query, Req, Res } from '@nestjs/common';
import { ApiHeader, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { Response } from 'express';
import { Consents, REGISTRATION_CONSENTS } from '../../domain/auth/consents';
import type { SocialSettingItemDto } from '../../domain/site/settings.dto';
import { LEGACY_SOCIAL_PLATFORMS, SOCIAL_PLACEMENTS } from '../../domain/site/social';
import { AuthPolicy } from '../../domain/site/settings';
import { Db } from '../../infra/prisma';
import { RedisStore } from '../../infra/redis';
import { Providers } from '../../infra/providers';
import { Env } from '../../config/env';
import { oauthFeatures } from '../../config/oauth';
import { Public } from '../../common/security';
import { HttpRequest } from '../../common/http';
import { requestLocale, resolveText } from '../../common/i18n';
import { TaggedCache } from '../../common/redis-tools';
export class SiteQuery {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(40) lang?: string;
}
@Injectable()
export class SiteService {
  constructor(
    private readonly db: Db,
    private readonly redis: RedisStore,
    private readonly providers: Providers,
    private readonly env: Env,
    private readonly cache: TaggedCache,
    private readonly consents: Consents,
  ) {}
  async health() {
    const ok = async (p: Promise<unknown>) => {
      try {
        await p;
        return 'ok';
      } catch {
        return 'error';
      }
    };
    const [db, redis, search, storage] = await Promise.all([
      ok(this.db.client.$queryRaw`SELECT 1`),
      ok(this.redis.client.ping()),
      ok(
        fetch(this.env.get('MEILI_HOST') + '/health', { signal: AbortSignal.timeout(3000) }).then(
          (r) => {
            if (!r.ok) throw new Error();
          },
        ),
      ),
      ok(this.providers.storageHealthy()),
    ]);
    return {
      status: [db, redis, search, storage].every((v) => v === 'ok') ? 'ok' : 'error',
      db,
      redis,
      search,
      storage,
    };
  }
  async countries(query: SiteQuery, accept: string | undefined) {
    const locales = await this.db.client.locale.findMany(),
      lang = requestLocale(locales, query.lang, accept);
    const countries = await this.db.client.country.findMany({ where: { enabled: true } });
    const collator = new Intl.Collator(lang);
    return countries
      .map((c) => ({
        code: c.code,
        name: resolveText(c.name, lang, locales).value,
        callingCode: c.callingCode,
        sort: c.sort,
      }))
      .sort((a, b) => a.sort - b.sort || collator.compare(a.name, b.name))
      .map(({ sort: _sort, ...c }) => c);
  }
  async site(
    query: SiteQuery,
    accept: string | undefined,
    authenticated: boolean,
    placementAware = false,
  ) {
    const locales = await this.db.client.locale.findMany({ orderBy: { sort: 'asc' } });
    const lang = requestLocale(locales, query.lang, accept);
    const load = async () => {
      const [currencies, settings] = await Promise.all([
        this.db.client.currency.findMany({ where: { enabled: true }, orderBy: { sort: 'asc' } }),
        this.db.client.siteSetting.findMany(),
      ]);
      const entries = Object.fromEntries(settings.map((s) => [s.key, s.value]));
      const basic = entries['site.basic'] as {
        name: unknown;
        logoFileId: string | null;
        faviconFileId: string | null;
      };
      const contact = entries['site.contact'] as { email: string; phone: string; address: unknown };
      const socials = (entries['site.social'] as unknown as SocialSettingItemDto[]).filter(
        (s) => s.enabled,
      );
      const seo = entries['site.seo'] as {
        title: unknown;
        description: unknown;
        keywords: unknown;
      };
      const policy = entries['auth.policy'] as unknown as AuthPolicy;
      const ids = [
        ...new Set(
          [
            basic.logoFileId,
            basic.faviconFileId,
            ...socials.flatMap((s) => [s.qrFileId, s.iconFileId]),
          ].filter((id): id is string => !!id),
        ),
      ];
      const assets = ids.length
        ? await this.db.client.file.findMany({
            where: {
              id: { in: ids },
              bucket: 'PUBLIC',
              status: 'READY',
              mime: { startsWith: 'image/' },
            },
          })
        : [];
      const byId = new Map(assets.map((f) => [f.id, f]));
      const image = (id: string | null | undefined) => {
        const file = id ? byId.get(id) : undefined;
        return file
          ? {
              id: file.id,
              url: this.providers.storage.publicUrl(file.objectKey),
              width: file.width,
              height: file.height,
              alt: resolveText(file.alt, lang, locales).value,
            }
          : null;
      };
      const [
        logo,
        favicon,
        social,
        season,
        registrationConsents,
        membershipConsents,
        guardian,
        publicPages,
      ] = await Promise.all([
        image(basic.logoFileId),
        image(basic.faviconFileId),
        socials
          .map((s) => ({
            id: s.id ?? s.platform,
            platform: s.platform,
            label: s.label?.trim() || null,
            accountName: s.accountName?.trim() || null,
            url: s.url || null,
            qr: image(s.qrFileId),
            icon: image(s.iconFileId),
            placements: s.placements ?? [...SOCIAL_PLACEMENTS],
          }))
          .filter((s) => s.placements.length && (s.accountName || s.url || s.qr)),
        this.db.client.season.findFirst({
          where: { isCurrent: true, status: 'PUBLISHED', deletedAt: null },
        }),
        this.consents.current(REGISTRATION_CONSENTS, lang),
        this.consents.current(['MEMBERSHIP_NOTICE', 'ID_INFO_NOTICE'], lang),
        this.consents.current(['GUARDIAN_NOTICE'], lang),
        this.db.client.page.findMany({
          where: {
            key: { in: ['LEGAL_NOTICE', 'COMMUNITY_RULES', 'COMMUNITY_GOVERNANCE'] },
            currentVersion: { gt: 0 },
            publishedAt: { lte: new Date() },
          },
          select: { key: true },
        }),
      ]);
      return {
        name: resolveText(basic?.name, lang, locales).value,
        logo,
        favicon,
        contact: {
          email: contact.email,
          phone: contact.phone,
          address: resolveText(contact.address, lang, locales).value,
        },
        // Old web clients render every returned account both in About and in the footer.
        social: placementAware
          ? social
          : social.filter(
              (s, i, arr) =>
                LEGACY_SOCIAL_PLATFORMS.has(s.platform) &&
                s.placements.includes('ABOUT') &&
                s.placements.includes('FOOTER') &&
                arr.findIndex(
                  (a) =>
                    a.platform === s.platform &&
                    a.placements.includes('ABOUT') &&
                    a.placements.includes('FOOTER'),
                ) === i,
            ),
        icp: entries['site.icp'],
        seo: {
          title: resolveText(seo.title, lang, locales).value,
          description: resolveText(seo.description, lang, locales).value,
          keywords: resolveText(seo.keywords, lang, locales).value,
        },
        currentSeason: season
          ? {
              id: season.id,
              year: season.year,
              name: resolveText(season.name, lang, locales).value,
            }
          : null,
        legal: {
          bindingLocales: (entries['i18n.config'] as { legalBindingLocales: string[] })
            .legalBindingLocales,
        },
        auth: {
          studentRegistrationEnabled: true,
          minorAgeThreshold: policy.minorAgeThreshold,
          minorPolicy: policy.minorPolicy,
          passwordMinLength: policy.passwordMinLength,
          allowedSmsCallingCodes: policy.allowedSmsCallingCodes,
        },
        wechatShare: this.env.get('OAUTH_MODE') === 'LIVE' && oauthAvailable(this.env, 'WECHAT_MP'),
        captcha: {
          provider: this.env.get('CAPTCHA_PROVIDER'),
          siteKey:
            this.env.get('CAPTCHA_PROVIDER') === 'TURNSTILE'
              ? this.env.get('CAPTCHA_APP_ID')
              : null,
        },
        registrationConsents,
        membershipConsents,
        guardianConsent: guardian[0] ?? null,
        publicPageKeys: publicPages.map(({ key }) => key).sort(),
        defaultLocale: locales.find((l) => l.isDefault)!.code,
        locales: locales
          .filter((l) => l.enabled)
          .map((l) => ({
            code: l.code,
            nativeName: l.nativeName,
            englishName: l.englishName,
            direction: l.direction,
            defaultCurrency: this.env.fxEnabled ? l.defaultCurrency : 'CNY',
          })),
        currencies: currencies.map((c) => ({
          code: c.code,
          symbol: c.symbol,
          name: resolveText(c.name, lang, locales).value,
          exponent: c.exponent,
        })),
        features: {
          ...oauthFeatures(this.env, entries.features as Record<string, boolean>),
          exchangeRates: this.env.fxEnabled,
        },
        shop: { orderMode: (entries['order.config'] as { mode: string }).mode },
      };
    };
    return authenticated
      ? load()
      : this.cache.remember(
          '/api/v1/site',
          {
            ...query,
            schema: 7,
            placementAware,
            oauth: oauthFeatures(this.env, {
              googleLogin: true,
              appleLogin: true,
              qqLogin: true,
              wechatLogin: true,
              xhsLogin: true,
            }),
            captchaProvider: this.env.get('CAPTCHA_PROVIDER'),
            captchaSiteKey: this.env.get('CAPTCHA_APP_ID'),
            localeRevisions: locales.map((l) => [l.code, l.updatedAt]),
          },
          lang,
          ['site'],
          600,
          load,
        );
  }
}
@ApiTags('Site')
@Public()
@Controller('api/v1')
export class SiteController {
  constructor(private readonly service: SiteService) {}
  @ApiDataResponse(HealthDto)
  @ApiDataResponse(HealthDto, { status: 503 })
  @Get('health')
  async health(@Res({ passthrough: true }) res: Response) {
    const value = await this.service.health();
    res.setHeader('Cache-Control', 'no-store');
    if (value.status !== 'ok') res.status(503);
    return value;
  }
  @ApiDataResponse(CountryDto, { array: true })
  @Get('countries')
  countries(@Query() query: SiteQuery, @Req() req: HttpRequest) {
    return this.service.countries(query, req.get('accept-language'));
  }
  @ApiHeader({
    name: 'X-XMarching-Social-View',
    required: false,
    description: 'Use placements to receive all enabled accounts with per-surface visibility.',
  })
  @ApiDataResponse(SiteConfigDto)
  @Get('site')
  site(
    @Query() query: SiteQuery,
    @Req() req: HttpRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.vary('X-XMarching-Social-View');
    return this.service.site(
      query,
      req.get('accept-language'),
      Boolean(req.principal),
      req.get('X-XMarching-Social-View') === 'placements',
    );
  }
}
