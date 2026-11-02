import { Controller, Get, Param, Query, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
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
  async team(@Param('slug') slug: string, @Query() q: SiteQuery, @Req() req: HttpRequest) {
    return this.review.team(slug, await this.settings.language(req));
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
