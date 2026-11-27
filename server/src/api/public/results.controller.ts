import { Controller, Get, Param, ParseIntPipe, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { HttpRequest } from '../../common/http';
import { Settings } from '../../domain/site/settings';
import { Rankings } from '../../domain/results/rankings';
import { Results } from '../../domain/results/results';
import { RankingViewDto, RankingQueryDto } from '../../domain/results/ranking.dto';
import { ResultsViewDto, SeasonWinnersDto } from '../../domain/results/result.dto';
import { SiteQuery } from './site.controller';
@ApiTags('Rankings and results')
@Public()
@Controller('api/v1')
export class ResultsController {
  constructor(
    private readonly rankings: Rankings,
    private readonly results: Results,
    private readonly settings: Settings,
  ) {}
  @Get('rankings')
  @ApiDataResponse(RankingViewDto)
  async rankingsView(@Query() q: RankingQueryDto, @Req() req: HttpRequest) {
    return this.rankings.view(q, await this.settings.language(req));
  }
  @Get('events/:slug/results')
  @ApiDataResponse(ResultsViewDto)
  async event(@Param('slug') slug: string, @Query() q: SiteQuery, @Req() req: HttpRequest) {
    return this.results.publicView(slug, await this.settings.language(req));
  }
  @Get('seasons/:year/winners')
  @ApiDataResponse(SeasonWinnersDto)
  async winners(
    @Param('year', ParseIntPipe) year: number,
    @Query() q: SiteQuery,
    @Req() req: HttpRequest,
  ) {
    return this.results.seasonWinners(year, await this.settings.language(req));
  }
}
