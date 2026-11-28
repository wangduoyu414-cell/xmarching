import { Controller, Get, Header, HttpCode, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public, AdminAudience, RequirePermissions } from '../common/security';
import { ApiDataResponse } from '../common/openapi';
import { HttpRequest } from '../common/http';
import { Search } from '../domain/search/search';
import { SearchQueryDto, SearchResultDto, SearchJobDto } from '../domain/search/search.dto';
import { Settings } from '../domain/site/settings';
@ApiTags('Search')
@Public()
@Controller('api/v1/search')
export class SearchController {
  constructor(
    private readonly search: Search,
    private readonly settings: Settings,
  ) {}
  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiDataResponse(SearchResultDto)
  async query(@Query() q: SearchQueryDto, @Req() req: HttpRequest) {
    return this.search.query(q, await this.settings.language(req));
  }
}
@ApiTags('Search administration')
@AdminAudience()
@Controller('api/admin/v1/search')
export class AdminSearchController {
  constructor(private readonly search: Search) {}
  @Post('rebuild')
  @HttpCode(200)
  @RequirePermissions('search:manage')
  @ApiDataResponse(SearchJobDto)
  rebuild() {
    return this.search.requestRebuild();
  }
}
