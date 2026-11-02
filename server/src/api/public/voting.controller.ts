import { Body, Controller, Get, HttpCode, Param, Post, Query, Req, Res } from '@nestjs/common';
import { ApiTags, ApiHeader } from '@nestjs/swagger';
import { Response } from 'express';
import { Public, RequireConsents } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { HttpRequest } from '../../common/http';
import { Idempotency } from '../../common/redis-tools';
import { Settings } from '../../domain/site/settings';
import { Votes } from '../../domain/voting/votes';
import {
  VoteCampaignCardDto,
  VoteCampaignViewDto,
  PublicVotesQueryDto,
  VoteInputDto,
  VoteResultDto,
} from '../../domain/voting/vote.dto';
import { SiteQuery } from './site.controller';
@ApiTags('Voting')
@Controller('api/v1/vote-campaigns')
export class VotingController {
  constructor(
    private readonly votes: Votes,
    private readonly settings: Settings,
    private readonly idem: Idempotency,
  ) {}
  @Get()
  @Public()
  @ApiDataResponse(VoteCampaignCardDto, { page: true })
  async list(@Query() q: PublicVotesQueryDto, @Req() req: HttpRequest) {
    return this.votes.list(q, await this.settings.language(req));
  }
  @Get('current')
  @Public()
  @ApiDataResponse(VoteCampaignViewDto, { nullable: true })
  async current(
    @Query() q: SiteQuery,
    @Req() req: HttpRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.setHeader('Cache-Control', 'private, no-store');
    const row = await this.votes.currentRow();
    return row ? this.votes.view(row, await this.settings.language(req), req.principal?.id) : null;
  }
  @Get(':id')
  @Public()
  @ApiDataResponse(VoteCampaignViewDto)
  async view(
    @Param('id') id: string,
    @Query() q: SiteQuery,
    @Req() req: HttpRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.setHeader('Cache-Control', 'private, no-store');
    return this.votes.view(
      await this.votes.publicRow(id),
      await this.settings.language(req),
      req.principal?.id,
    );
  }
  @Post(':id/votes')
  @HttpCode(200)
  @RequireConsents()
  @ApiDataResponse(VoteResultDto)
  @ApiHeader({ name: 'Idempotency-Key', required: false, description: 'UUID v4' })
  async cast(@Param('id') id: string, @Body() input: VoteInputDto, @Req() req: HttpRequest) {
    const key = req.get('idempotency-key');
    if (!key) return this.votes.cast(id, input, req);
    return (
      await this.idem.execute(
        'vote:' + req.principal!.id + ':' + id.toUpperCase(),
        key,
        input,
        async () => ({ httpStatus: 200, body: await this.votes.cast(id, input, req) }),
      )
    ).body;
  }
}
