import { Controller, Get, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { HttpRequest } from '../../common/http';
import { Settings } from '../../domain/site/settings';
import { SiteAggregates } from '../../domain/site/aggregates';
import { HomeViewDto, SitemapEntryDto } from '../../domain/site/aggregate.dto';
import { SiteQuery } from './site.controller';
@ApiTags('Site aggregates')
@Public()
@Controller('api/v1')
export class SiteAggregatesController {
  constructor(
    private readonly service: SiteAggregates,
    private readonly settings: Settings,
  ) {}
  @Get('home')
  @ApiDataResponse(HomeViewDto)
  async home(@Query() _q: SiteQuery, @Req() req: HttpRequest) {
    return this.service.home(await this.settings.language(req), Boolean(req.principal));
  }
  @Get('sitemap')
  @ApiDataResponse(SitemapEntryDto, { array: true })
  sitemap(@Req() req: HttpRequest) {
    return this.service.sitemap(Boolean(req.principal));
  }
}
