import { VoteModeration } from '../../domain/voting/vote-moderation';
import {
  VoteModerationDto,
  VoteFlagDto,
  VoteAffectedDto,
  VoteImportTeamsResultDto,
} from '../../domain/voting/vote.dto';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse, ApiEmptyResponse } from '../../common/openapi';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import { ContentCatalog } from '../../domain/content/catalog';
import { ContentSortDto } from '../../domain/content/shared.dto';
import { VoteAdmin } from '../../domain/voting/vote-admin';
import {
  AdminVoteCampaignDto,
  VoteCampaignInputDto,
  VoteCampaignPatchDto,
  AdminVoteQueryDto,
  VoteItemInputDto,
  VoteItemPatchDto,
  AdminVoteItemDto,
  VoteStatsDto,
  VoteRecordsQueryDto,
  AdminVoteRecordDto,
} from '../../domain/voting/vote.dto';
@ApiTags('Voting administration')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/vote-campaigns')
export class AdminVotingController {
  constructor(
    private readonly catalog: ContentCatalog,
    private readonly votes: VoteAdmin,
  ) {}
  @Get()
  @RequirePermissions('vote:read')
  @ApiDataResponse(AdminVoteCampaignDto, { page: true })
  list(@Query() q: AdminVoteQueryDto) {
    return this.catalog.list('VOTE_CAMPAIGN', q);
  }
  @Put('sort')
  @HttpCode(204)
  @RequirePermissions('vote:write')
  @ApiEmptyResponse()
  sort(@Body() input: ContentSortDto, @Req() req: HttpRequest) {
    return this.catalog.sort('VOTE_CAMPAIGN', input.items, auditActor(req));
  }
  @Get(':id')
  @RequirePermissions('vote:read')
  @ApiDataResponse(AdminVoteCampaignDto)
  detail(@Param('id') id: string) {
    return this.catalog.detail('VOTE_CAMPAIGN', id);
  }
  @Post()
  @RequirePermissions('vote:write')
  @ApiDataResponse(AdminVoteCampaignDto, { status: 201 })
  create(@Body() input: VoteCampaignInputDto, @Req() req: HttpRequest) {
    return this.catalog.save('VOTE_CAMPAIGN', input, req.principal!, auditActor(req));
  }
  @Patch(':id')
  @RequirePermissions('vote:write')
  @ApiDataResponse(AdminVoteCampaignDto)
  update(@Param('id') id: string, @Body() input: VoteCampaignPatchDto, @Req() req: HttpRequest) {
    return this.catalog.save('VOTE_CAMPAIGN', input, req.principal!, auditActor(req), id);
  }
  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('vote:write')
  @ApiEmptyResponse()
  async remove(@Param('id') id: string, @Req() req: HttpRequest) {
    await this.catalog.action('VOTE_CAMPAIGN', id, 'delete', req.principal!, auditActor(req));
  }
  @Post(':id/restore')
  @HttpCode(200)
  @RequirePermissions('vote:write')
  @ApiDataResponse(AdminVoteCampaignDto)
  restore(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.catalog.action('VOTE_CAMPAIGN', id, 'restore', req.principal!, auditActor(req));
  }
  @Post(':id/publish')
  @HttpCode(200)
  @RequirePermissions('vote:write')
  @ApiDataResponse(AdminVoteCampaignDto)
  publish(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.catalog.action('VOTE_CAMPAIGN', id, 'publish', req.principal!, auditActor(req));
  }
  @Post(':id/cancel')
  @HttpCode(200)
  @RequirePermissions('vote:write')
  @ApiDataResponse(AdminVoteCampaignDto)
  cancel(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.catalog.action('VOTE_CAMPAIGN', id, 'cancel', req.principal!, auditActor(req));
  }
  @Get(':id/items')
  @RequirePermissions('vote:read')
  @ApiDataResponse(AdminVoteItemDto, { array: true })
  items(@Param('id') id: string) {
    return this.votes.items(id);
  }
  @Post(':id/items')
  @RequirePermissions('vote:write')
  @ApiDataResponse(AdminVoteItemDto, { status: 201 })
  createItem(@Param('id') id: string, @Body() input: VoteItemInputDto, @Req() req: HttpRequest) {
    return this.votes.saveItem(id, input, auditActor(req));
  }
  @Post(':id/items/import-teams')
  @HttpCode(200)
  @RequirePermissions('vote:write')
  @ApiDataResponse(VoteImportTeamsResultDto)
  importTeams(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.votes.importTeams(id, auditActor(req));
  }
  @Put(':id/items/sort')
  @HttpCode(204)
  @RequirePermissions('vote:write')
  @ApiEmptyResponse()
  sortItems(@Param('id') id: string, @Body() input: ContentSortDto, @Req() req: HttpRequest) {
    return this.votes.sortItems(id, input.items, auditActor(req));
  }
  @Patch(':id/items/:itemId')
  @RequirePermissions('vote:write')
  @ApiDataResponse(AdminVoteItemDto)
  updateItem(
    @Param('id') id: string,
    @Param('itemId') itemId: string,
    @Body() input: VoteItemPatchDto,
    @Req() req: HttpRequest,
  ) {
    return this.votes.saveItem(id, input, auditActor(req), itemId);
  }
  @Delete(':id/items/:itemId')
  @HttpCode(204)
  @RequirePermissions('vote:write')
  @ApiEmptyResponse()
  removeItem(@Param('id') id: string, @Param('itemId') itemId: string, @Req() req: HttpRequest) {
    return this.votes.removeItem(id, itemId, auditActor(req));
  }
  @Get(':id/stats')
  @RequirePermissions('vote:read')
  @ApiDataResponse(VoteStatsDto)
  stats(@Param('id') id: string) {
    return this.votes.stats(id);
  }
  @Get(':id/records')
  @RequirePermissions('vote:read')
  @ApiDataResponse(AdminVoteRecordDto, { page: true })
  records(@Param('id') id: string, @Query() q: VoteRecordsQueryDto) {
    return this.votes.records(id, q);
  }
}

@ApiTags('Vote review')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/vote-records')
export class VoteModerationController {
  constructor(private readonly moderation: VoteModeration) {}
  @Post('flag')
  @HttpCode(200)
  @RequirePermissions('vote:moderate')
  @ApiDataResponse(VoteAffectedDto)
  flag(@Body() input: VoteFlagDto, @Req() req: HttpRequest) {
    return this.moderation.flag(input.ids, input.reason, auditActor(req));
  }
  @Post('invalidate')
  @HttpCode(200)
  @RequirePermissions('vote:moderate')
  @ApiDataResponse(VoteAffectedDto)
  invalidate(@Body() input: VoteModerationDto, @Req() req: HttpRequest) {
    return this.moderation.review(input.ids, 'invalidate', auditActor(req));
  }
  @Post('restore')
  @HttpCode(200)
  @RequirePermissions('vote:moderate')
  @ApiDataResponse(VoteAffectedDto)
  restore(@Body() input: VoteModerationDto, @Req() req: HttpRequest) {
    return this.moderation.review(input.ids, 'restore', auditActor(req));
  }
}
