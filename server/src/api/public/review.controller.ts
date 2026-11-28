import { Controller, Get, Param, Query, Req, Res } from '@nestjs/common';
import { ApiResponse, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { Public } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { HttpRequest } from '../../common/http';
import { Settings } from '../../domain/site/settings';
import { PublicReview } from '../../domain/review/public-review';
import {
  PublicTeamsQueryDto,
  PublicWorksQueryDto,
  TeamCardDto,
  TeamDetailDto,
  WorkCardDto,
  WorkDetailDto,
} from '../../domain/review/review.dto';
import { SiteQuery } from './site.controller';
@ApiTags('Season review')
@Controller('api/v1')
export class ReviewController {
  constructor(
    private readonly review: PublicReview,
    private readonly settings: Settings,
  ) {}
  @Get('teams')
  @Public()
  @ApiDataResponse(TeamCardDto, { page: true })
  async teams(@Query() q: PublicTeamsQueryDto, @Req() req: HttpRequest) {
    return this.review.teams(q, await this.settings.language(req));
  }
  @Get('teams/:slug')
  @Public()
  @ApiDataResponse(TeamDetailDto)
  @ApiResponse({ status: 308, description: '旧乐团入口重定向到合并后的公开档案' })
  async team(
    @Param('slug') slug: string,
    @Query() q: SiteQuery,
    @Req() req: HttpRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const lang = await this.settings.language(req);
    const row = await this.review.team(slug, lang);
    if (row.slug !== slug)
      res
        .status(308)
        .setHeader('Location', '/api/v1/teams/' + row.slug + '?lang=' + encodeURIComponent(lang));
    res.setHeader('Cache-Control', 'no-store');
    return row;
  }
  @Get('works')
  @Public()
  @ApiDataResponse(WorkCardDto, { page: true })
  async works(@Query() q: PublicWorksQueryDto, @Req() req: HttpRequest) {
    return this.review.works(q, await this.settings.language(req));
  }
  @Get('works/:id')
  @Public()
  @ApiDataResponse(WorkDetailDto)
  async work(
    @Param('id') id: string,
    @Query() q: SiteQuery,
    @Req() req: HttpRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.setHeader('Cache-Control', 'private, no-store');
    return this.review.work(id, await this.settings.language(req), req.principal?.id);
  }
}
