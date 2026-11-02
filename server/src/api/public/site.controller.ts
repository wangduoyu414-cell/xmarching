import { ApiDataResponse } from '../../common/openapi';
import { CountryDto, HealthDto, SiteConfigDto } from '../../domain/site/response.dto';
import { Controller, Get, Injectable, Query, Req, Res } from '@nestjs/common';
import { ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { Response } from 'express';
import { Consents, REGISTRATION_CONSENTS } from '../../domain/auth/consents';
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
  async site(query: SiteQuery, accept: string | undefined, authenticated: boolean) {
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
      const socials = entries['site.social'] as {
        platform: string;
        url?: string;
        qrFileId?: string;
        enabled: boolean;
      }[];
      const seo = entries['site.seo'] as {
        title: unknown;
        description: unknown;
        keywords: unknown;
      };
      const policy = entries['auth.policy'] as unknown as AuthPolicy;
      const image = async (id: string | null | undefined) => {
        const file = id
          ? await this.db.client.file.findFirst({
              where: { id, bucket: 'PUBLIC', status: 'READY', mime: { startsWith: 'image/' } },
            })
          : null;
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
      const [logo, favicon, social, season, registrationConsents, membershipConsents, guardian] =
        await Promise.all([
          image(basic.logoFileId),
          image(basic.faviconFileId),
          Promise.all(
            socials
              .filter((s) => s.enabled)
              .map(async (s) => ({
                platform: s.platform,
                url: s.url ?? null,
                qr: await image(s.qrFileId),
              })),
          ),
          this.db.client.season.findFirst({
            where: { isCurrent: true, status: 'PUBLISHED', deletedAt: null },
          }),
          this.consents.current(REGISTRATION_CONSENTS, lang),
          this.consents.current(['MEMBERSHIP_NOTICE', 'ID_INFO_NOTICE'], lang),
          this.consents.current(['GUARDIAN_NOTICE'], lang),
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
        social,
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
          minorAgeThreshold: policy.minorAgeThreshold,
          minorPolicy: policy.minorPolicy,
          passwordMinLength: policy.passwordMinLength,
          allowedSmsCallingCodes: policy.allowedSmsCallingCodes,
        },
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
        defaultLocale: locales.find((l) => l.isDefault)!.code,
        locales: locales
          .filter((l) => l.enabled)
          .map((l) => ({
            code: l.code,
            nativeName: l.nativeName,
            englishName: l.englishName,
            direction: l.direction,
            defaultCurrency: l.defaultCurrency,
          })),
        currencies: currencies.map((c) => ({
          code: c.code,
          symbol: c.symbol,
          name: resolveText(c.name, lang, locales).value,
          exponent: c.exponent,
        })),
        features: oauthFeatures(this.env, entries.features as Record<string, boolean>),
        shop: { orderMode: (entries['order.config'] as { mode: string }).mode },
      };
    };
    return authenticated
      ? load()
      : this.cache.remember(
          '/api/v1/site',
          {
            ...query,
            schema: 4,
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
  @ApiDataResponse(SiteConfigDto)
  @Get('site')
  site(@Query() query: SiteQuery, @Req() req: HttpRequest) {
    return this.service.site(query, req.get('accept-language'), Boolean(req.principal));
  }
}
