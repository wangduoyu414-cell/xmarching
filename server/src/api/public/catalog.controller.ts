import { Controller, Get, Param, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { HttpRequest } from '../../common/http';
import { TaggedCache } from '../../common/redis-tools';
import { Settings } from '../../domain/site/settings';
import { PublicCatalog } from '../../domain/content/catalog-public';
import { SiteQuery } from './site.controller';
import {
  BannerPublicQueryDto,
  BannerItemDto,
  PartnerItemDto,
  BaseCardDto,
  BaseDetailDto,
  LeaderItemDto,
  ExpertCardDto,
  ExpertDetailDto,
  ExpertPublicQueryDto,
  ExpertDistributionDto,
  SpecialtyOptionDto,
  AboutViewDto,
} from '../../domain/content/catalog-public.dto';
@ApiTags('About and marketing')
@Public()
@Controller('api/v1')
export class CatalogController {
  constructor(
    private readonly catalog: PublicCatalog,
    private readonly settings: Settings,
    private readonly cache: TaggedCache,
  ) {}
  private async cached<T>(
    path: string,
    q: object,
    req: HttpRequest,
    tags: string[],
    load: (lang: string) => Promise<T>,
  ) {
    const lang = await this.settings.language(req);
    return req.principal
      ? load(lang)
      : this.cache.remember(path, q, lang, tags, 60, () => load(lang));
  }
  // Time-window filtering must be evaluated at request time, including when no editor writes occur.
  @Get('banners')
  @ApiDataResponse(BannerItemDto, { array: true })
  async banners(@Query() q: BannerPublicQueryDto, @Req() req: HttpRequest) {
    return this.catalog.banners(await this.settings.language(req), q.position as 'HOME_HERO');
  }
  @Get('partners')
  @ApiDataResponse(PartnerItemDto, { array: true })
  partners(@Query() q: SiteQuery, @Req() req: HttpRequest) {
    return this.cached('/partners', q, req, ['partners'], (lang) => this.catalog.partners(lang));
  }
  @Get('about')
  @ApiDataResponse(AboutViewDto)
  about(@Query() q: SiteQuery, @Req() req: HttpRequest) {
    return this.cached('/about', q, req, ['about', 'pages', 'page:ABOUT_INTRO'], (lang) =>
      this.catalog.about(lang),
    );
  }
  @Get('bases')
  @ApiDataResponse(BaseCardDto, { array: true })
  bases(@Query() q: SiteQuery, @Req() req: HttpRequest) {
    return this.cached('/bases', q, req, ['about'], (lang) => this.catalog.bases(lang));
  }
  @Get('bases/:slug')
  @ApiDataResponse(BaseDetailDto)
  base(@Param('slug') slug: string, @Query() q: SiteQuery, @Req() req: HttpRequest) {
    return this.cached('/bases/' + slug, q, req, ['about', 'base:' + slug], (lang) =>
      this.catalog.base(slug, lang),
    );
  }
  @Get('leaders')
  @ApiDataResponse(LeaderItemDto, { array: true })
  leaders(@Query() q: SiteQuery, @Req() req: HttpRequest) {
    return this.cached('/leaders', q, req, ['about'], (lang) => this.catalog.leaders(lang));
  }
  @Get('expert-specialties')
  @ApiDataResponse(SpecialtyOptionDto, { array: true })
  specialties(@Query() q: SiteQuery, @Req() req: HttpRequest) {
    return this.cached('/expert-specialties', q, req, ['experts', 'courses'], (lang) =>
      this.catalog.specialties(lang),
    );
  }
  @Get('experts')
  @ApiDataResponse(ExpertCardDto, { page: true })
  experts(@Query() q: ExpertPublicQueryDto, @Req() req: HttpRequest) {
    return this.cached('/experts', q, req, ['experts'], (lang) => this.catalog.experts(q, lang));
  }
  @Get('experts/distribution')
  @ApiDataResponse(ExpertDistributionDto)
  distribution(@Query() q: SiteQuery, @Req() req: HttpRequest) {
    return this.cached('/experts/distribution', q, req, ['experts'], (lang) =>
      this.catalog.distribution(lang),
    );
  }
  @Get('experts/:id')
  @ApiDataResponse(ExpertDetailDto)
  expert(@Param('id') id: string, @Query() q: SiteQuery, @Req() req: HttpRequest) {
    return this.cached('/experts/' + id, q, req, ['experts', 'expert:' + id], (lang) =>
      this.catalog.expert(id, lang),
    );
  }
}
