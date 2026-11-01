import { ApiDataResponse } from '../../common/openapi';
import { HealthDto, SiteP0Dto } from '../../domain/site/response.dto';
import { Controller, Get, Injectable, Query, Req, Res } from '@nestjs/common';
import { ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { Response } from 'express';
import { Db } from '../../infra/prisma';
import { RedisStore } from '../../infra/redis';
import { Providers } from '../../infra/providers';
import { Env } from '../../config/env';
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
  async site(query: SiteQuery, accept: string | undefined, authenticated: boolean) {
    const locales = await this.db.client.locale.findMany({ orderBy: { sort: 'asc' } });
    const lang = requestLocale(locales, query.lang, accept);
    const load = async () => {
      const [currencies, settings] = await Promise.all([
        this.db.client.currency.findMany({ where: { enabled: true }, orderBy: { sort: 'asc' } }),
        this.db.client.siteSetting.findMany(),
      ]);
      const entries = Object.fromEntries(settings.map((s) => [s.key, s.value]));
      const basic = entries['site.basic'] as { name: unknown };
      return {
        name: resolveText(basic?.name, lang, locales).value,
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
        features: entries.features,
        shop: { orderMode: (entries['order.config'] as { mode: string }).mode },
      };
    };
    return authenticated
      ? load()
      : this.cache.remember('/api/v1/site', query, lang, ['site'], 600, load);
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
  @ApiDataResponse(SiteP0Dto)
  @Get('site')
  site(@Query() query: SiteQuery, @Req() req: HttpRequest) {
    return this.service.site(query, req.get('accept-language'), Boolean(req.principal));
  }
}
