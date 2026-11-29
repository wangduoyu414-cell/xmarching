import { Settings } from '../../domain/site/settings';
import { GraphPublic } from '../../domain/ecosystem/graph-public';
import {
  GraphReadQueryDto,
  MyTeamMemberDto,
  PersonPublicDto,
  PersonPublicResumeDto,
  ShowPublicDto,
  ShowPublicCardDto,
  CreditPublicDto,
} from '../../domain/ecosystem/graph-public.dto';
import { Disclosures } from '../../domain/ecosystem/disclosures';
import { Backfill } from '../../domain/ecosystem/backfill';
import { BackfillSettingDto } from '../../domain/ecosystem/graph.dto';
import { Response } from 'express';
import { GraphSharing } from '../../domain/ecosystem/graph-sharing';
import { GraphCatalog } from '../../domain/ecosystem/graph-catalog';
import { GraphRelations } from '../../domain/ecosystem/graph-relations';
import {
  PersonSelfPatchDto,
  ShowLinksDto,
  ShowMusicDto,
  ShowMusicInputDto,
} from '../../domain/ecosystem/graph.dto';
import { TeamInvites } from '../../domain/ecosystem/team-invites';
import { HttpRequest } from '../../common/http';
import { auditActor } from '../../common/audit';
import { Idempotency } from '../../common/redis-tools';
import { planWrite } from '../../common/plan-mutation';
import { PlanMutation } from '../../common/plan-mutation';
import {
  Controller,
  Body,
  Query,
  Req,
  Res,
  Param,
  Get,
  Post,
  Patch,
  Delete,
  HttpCode,
  Header,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiExtension,
  ApiParam,
  ApiResponse,
  ApiQuery,
} from '@nestjs/swagger';
import { Public } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import {
  PersonDto,
  TeamMemberInputDto,
  TeamMemberPatchDto,
  TeamMemberDto,
  TeamRosterMemberDto,
  TeamJoinInputDto,
  ShowInputDto,
  ShowPatchDto,
  ShowDto,
  ShowWorkInputDto,
  CreditInputDto,
  CreditDto,
  MyCreditDto,
  MusicPieceDto,
  MentorshipInputDto,
  MentorshipDto,
  FollowInputDto,
  FollowDto,
  FollowDeleteInputDto,
  VerifyResultDto,
  ShareCardInputDto,
  ShareCardDto,
  DisclosurePublicDto,
} from '../../domain/ecosystem/graph.dto';
import { PlanOkDto, PlanReasonDto, PlanListQueryDto } from '../../domain/ecosystem/shared.dto';

@ApiTags('Plan · graph · public')
@Controller('/api/v1')
export class PlanGraphPublicController {
  constructor(
    private readonly disclosures: Disclosures,
    private readonly backfill: Backfill,
    private readonly sharing: GraphSharing,
    private readonly invites: TeamInvites,
    private readonly catalog: GraphCatalog,
    private readonly publicViews: GraphPublic,
    private readonly settings: Settings,
    private readonly relations: GraphRelations,
    private readonly idem: Idempotency,
  ) {}
  @Get('backfill-settings')
  @ApiOperation({
    operationId: 'PlanGraphPublicController_getBackfillSettings',
    summary: '历史补录范围与提示',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiDataResponse(BackfillSettingDto)
  getBackfillSettings() {
    return this.backfill.settings();
  }

  @Get('disclosures')
  @ApiOperation({
    operationId: 'PlanGraphPublicController_getDisclosures',
    summary: 'GET /api/v1/disclosures',
    description: '公开说明按有效期和关联档案可见性过滤；种子跟进记录仅后台可见。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Public()
  @ApiDataResponse(DisclosurePublicDto, { array: true })
  @Header('Cache-Control', 'no-store')
  async getDisclosures(@Query() query: GraphReadQueryDto, @Req() req: HttpRequest) {
    return this.disclosures.publicList(query, await this.settings.language(req));
  }

  @Delete('follows')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_deleteFollows',
    summary: 'DELETE /api/v1/follows',
    description: '按当前公开状态及隐私过滤。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PlanOkDto)
  deleteFollows(@Req() req: HttpRequest, @Body() input: FollowDeleteInputDto) {
    return planWrite(this.idem, req, () => this.sharing.follow(req.principal!, input, true));
  }

  @Post('follows')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_postFollows',
    summary: 'POST /api/v1/follows',
    description: '按当前公开状态及隐私过滤。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @HttpCode(200)
  @ApiDataResponse(FollowDto)
  postFollows(@Req() req: HttpRequest, @Body() input: FollowInputDto) {
    return planWrite(this.idem, req, () => this.sharing.follow(req.principal!, input));
  }

  @Post('mentorships')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_postMentorships',
    summary: 'POST /api/v1/mentorships',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @HttpCode(200)
  @ApiDataResponse(MentorshipDto)
  postMentorships(@Req() req: HttpRequest, @Body() input: MentorshipInputDto) {
    return planWrite(this.idem, req, () =>
      this.relations.mentorship(req.principal!, input, auditActor(req)),
    );
  }

  @Post('share-cards')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_postShareCards',
    summary: 'POST /api/v1/share-cards',
    description:
      '按当前公开状态及隐私过滤；当前进程同时渲染 2 张、最多等待 20 张，等待超过 15 秒或队满返回 503 POSTER_BUSY、Retry-After: 5。成功仍同步返回文件。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @HttpCode(200)
  @ApiDataResponse(ShareCardDto)
  postShareCards(@Req() req: HttpRequest, @Body() input: ShareCardInputDto) {
    return planWrite(this.idem, req, () =>
      this.sharing.create(req.principal!, input, auditActor(req)),
    );
  }

  @Get('me/follows')
  @ApiOperation({
    operationId: 'PlanGraphPublicController_getMeFollows',
    summary: 'GET /api/v1/me/follows',
    description: '按当前公开状态及隐私过滤。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(FollowDto, { page: true })
  getMeFollows(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.sharing.follows(req.principal!, query);
  }

  @Patch('me/person')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_patchMePerson',
    summary: 'PATCH /api/v1/me/person',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PersonDto)
  patchMePerson(@Req() req: HttpRequest, @Body() input: PersonSelfPatchDto) {
    return planWrite(this.idem, req, () =>
      this.catalog.saveSelf(req.principal!, input, auditActor(req)),
    );
  }

  @Get('music/:id')
  @ApiOperation({
    operationId: 'PlanGraphPublicController_getMusicId',
    summary: 'GET /api/v1/music/{id}',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Public()
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(MusicPieceDto)
  @ApiResponse({ status: 308, description: '旧档案合并至 Location 指向的公开档案' })
  @Header('Cache-Control', 'no-store')
  async getMusicId(@Param('id') id: string, @Res({ passthrough: true }) res: Response) {
    const row = await this.catalog.detail('music', id);
    if (row.id !== id) res.status(308).setHeader('Location', '/api/v1/music/' + row.id);
    return row;
  }

  @Get('people/:id')
  @ApiOperation({
    operationId: 'PlanGraphPublicController_getPeopleId',
    summary: 'GET /api/v1/people/{id}',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Public()
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PersonPublicDto)
  @ApiQuery({ name: 'lang', required: false, type: String })
  @ApiResponse({ status: 308, description: '旧档案合并至 Location 指向的公开档案' })
  @Header('Cache-Control', 'no-store')
  async getPeopleId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const row = await this.publicViews.person(id, await this.settings.language(req));
    if (row.id !== id && row.slug !== id)
      res.status(308).setHeader('Location', '/api/v1/people/' + row.id);
    return row;
  }

  @Get('shows/:id')
  @ApiOperation({
    operationId: 'PlanGraphPublicController_getShowsId',
    summary: 'GET /api/v1/shows/{id}',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Public()
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ShowPublicDto)
  @ApiQuery({ name: 'lang', required: false, type: String })
  @ApiResponse({ status: 308, description: '旧档案合并至 Location 指向的公开档案' })
  @Header('Cache-Control', 'no-store')
  async getShowsId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const row = await this.publicViews.show(id, await this.settings.language(req));
    if (row.id !== id) res.status(308).setHeader('Location', '/api/v1/shows/' + row.id);
    return row;
  }

  @Patch('shows/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_patchShowsId',
    summary: 'PATCH /api/v1/shows/{id}',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ShowDto)
  patchShowsId(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: ShowPatchDto) {
    return planWrite(this.idem, req, () =>
      this.catalog.save('shows', req.principal!, input, auditActor(req), id),
    );
  }

  @Patch('team-members/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_patchTeamMembersId',
    summary: 'PATCH /api/v1/team-members/{id}',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(TeamMemberDto)
  patchTeamMembersId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: TeamMemberPatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.invites.saveMember(req.principal!, undefined, input, auditActor(req), id),
    );
  }

  @Get('verify/:code')
  @ApiOperation({
    operationId: 'PlanGraphPublicController_getVerifyCode',
    summary: 'GET /api/v1/verify/{code}',
    description: '按当前公开状态及隐私过滤。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Public()
  @Header('Cache-Control', 'private, no-store')
  @ApiParam({ name: 'code', type: String })
  @ApiDataResponse(VerifyResultDto)
  getVerifyCode(@Req() req: HttpRequest, @Param('code') code: string) {
    return this.sharing.verify(code, req.ip ?? 'unknown');
  }

  @Post('credits/:id/confirm')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_postCreditsIdConfirm',
    summary: 'POST /api/v1/credits/{id}/confirm',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(CreditDto)
  postCreditsIdConfirm(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanReasonDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.relations.creditDecision(req.principal!, id, 'CONFIRM', input.reason, auditActor(req)),
    );
  }

  @Post('credits/:id/dispute')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_postCreditsIdDispute',
    summary: 'POST /api/v1/credits/{id}/dispute',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(CreditDto)
  postCreditsIdDispute(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanReasonDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.relations.creditDecision(req.principal!, id, 'DISPUTE', input.reason, auditActor(req)),
    );
  }

  @Post('credits/:id/reject')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_postCreditsIdReject',
    summary: 'POST /api/v1/credits/{id}/reject',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(CreditDto)
  postCreditsIdReject(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanReasonDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.relations.creditDecision(req.principal!, id, 'REJECT', input.reason, auditActor(req)),
    );
  }

  @Post('mentorships/:id/confirm')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_postMentorshipsIdConfirm',
    summary: 'POST /api/v1/mentorships/{id}/confirm',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(MentorshipDto)
  postMentorshipsIdConfirm(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanReasonDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.relations.mentorshipDecision(req.principal!, id, true, input.reason, auditActor(req)),
    );
  }

  @Post('mentorships/:id/reject')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_postMentorshipsIdReject',
    summary: 'POST /api/v1/mentorships/{id}/reject',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(MentorshipDto)
  postMentorshipsIdReject(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanReasonDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.relations.mentorshipDecision(req.principal!, id, false, input.reason, auditActor(req)),
    );
  }

  @Get('people/:id/resume')
  @ApiOperation({
    operationId: 'PlanGraphPublicController_getPeopleIdResume',
    summary: 'GET /api/v1/people/{id}/resume',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Public()
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PersonPublicResumeDto)
  @ApiQuery({ name: 'lang', required: false, type: String })
  @Header('Cache-Control', 'no-store')
  async getPeopleIdResume(@Req() req: HttpRequest, @Param('id') id: string) {
    const { items, ...person } = await this.publicViews.person(
      id,
      await this.settings.language(req),
    );
    return { person, items };
  }

  @Get('shows/:id/credits')
  @ApiOperation({
    operationId: 'PlanGraphPublicController_getShowsIdCredits',
    summary: 'GET /api/v1/shows/{id}/credits',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Public()
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(CreditPublicDto, { array: true })
  @ApiQuery({ name: 'lang', required: false, type: String })
  @Header('Cache-Control', 'no-store')
  async getShowsIdCredits(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.relations.credits(id, undefined, await this.settings.language(req));
  }

  @Post('shows/:id/credits')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_postShowsIdCredits',
    summary: 'POST /api/v1/shows/{id}/credits',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(CreditDto)
  postShowsIdCredits(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: CreditInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.relations.credit(req.principal!, id, input, auditActor(req)),
    );
  }

  @Post('shows/:id/works')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_postShowsIdWorks',
    summary: 'POST /api/v1/shows/{id}/works',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ShowDto)
  postShowsIdWorks(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: ShowWorkInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.relations.work(req.principal!, id, input.workId, auditActor(req)),
    );
  }

  @Post('team-members/:id/confirm')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_postTeamMembersIdConfirm',
    summary: 'POST /api/v1/team-members/{id}/confirm',
    description: 'Implemented through the school membership workflow.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(TeamMemberDto)
  async postTeamMembersIdConfirm(
    @Param('id') id: string,
    @Body() input: PlanReasonDto,
    @Req() req: HttpRequest,
  ) {
    return planWrite(this.idem, req, () =>
      this.invites.decision(req.principal!, id, 'CONFIRM', input.reason, auditActor(req)),
    );
  }

  @Post('team-members/:id/leave')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_postTeamMembersIdLeave',
    summary: 'POST /api/v1/team-members/{id}/leave',
    description: 'Implemented through the school membership workflow.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(TeamMemberDto)
  async postTeamMembersIdLeave(
    @Param('id') id: string,
    @Body() input: PlanReasonDto,
    @Req() req: HttpRequest,
  ) {
    return planWrite(this.idem, req, () =>
      this.invites.decision(req.principal!, id, 'LEAVE', input.reason, auditActor(req)),
    );
  }

  @Post('team-members/:id/reject')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_postTeamMembersIdReject',
    summary: 'POST /api/v1/team-members/{id}/reject',
    description: 'Implemented through the school membership workflow.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(TeamMemberDto)
  async postTeamMembersIdReject(
    @Param('id') id: string,
    @Body() input: PlanReasonDto,
    @Req() req: HttpRequest,
  ) {
    return planWrite(this.idem, req, () =>
      this.invites.decision(req.principal!, id, 'REJECT', input.reason, auditActor(req)),
    );
  }

  @Post('teams/:id/join-requests')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_postTeamsIdJoinRequests',
    summary: 'POST /api/v1/teams/{id}/join-requests',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(TeamMemberDto)
  postTeamsIdJoinRequests(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: TeamJoinInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.invites.apply(req.principal!, id, input, auditActor(req)),
    );
  }

  @Post('teams/:id/members')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_postTeamsIdMembers',
    summary: 'POST /api/v1/teams/{id}/members',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(TeamMemberDto)
  postTeamsIdMembers(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: TeamMemberInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.invites.saveMember(req.principal!, id, input, auditActor(req)),
    );
  }

  @Public()
  @Get('teams/:id/roster')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    operationId: 'PlanGraphPublicController_getTeamsIdRoster',
    summary: 'GET /api/v1/teams/{id}/roster',
    description:
      '访客仅可读已发布乐团的点阵与声部；当前团员和本团老师可读未公开乐团，成年昵称遵循 roster.display，未成年人始终为点。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(TeamRosterMemberDto, { array: true })
  getTeamsIdRoster(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.relations.roster(id, req.principal);
  }

  @Post('teams/:id/shows')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_postTeamsIdShows',
    summary: 'POST /api/v1/teams/{id}/shows',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ShowDto)
  postTeamsIdShows(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: ShowInputDto) {
    return planWrite(this.idem, req, () =>
      this.catalog.save('shows', req.principal!, input, auditActor(req), undefined, id),
    );
  }

  @Get('me/person')
  @ApiOperation({
    operationId: 'PlanGraphPublicController_getMePerson',
    summary: 'GET /api/v1/me/person',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PersonDto)
  getMePerson(@Req() req: HttpRequest) {
    return this.catalog.self(req.principal!);
  }

  @Get('me/credits')
  @ApiOperation({
    operationId: 'PlanGraphPublicController_getcreditList',
    summary: 'GET /api/v1/me/credits',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MyCreditDto, { page: true })
  @Header('Cache-Control', 'no-store')
  async getcreditList(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.relations.creditList(req.principal!, query, await this.settings.language(req));
  }

  @Get('me/mentorships')
  @ApiOperation({
    operationId: 'PlanGraphPublicController_getmentorshipList',
    summary: 'GET /api/v1/me/mentorships',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MentorshipDto, { page: true })
  getmentorshipList(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.relations.mentorshipList(req.principal!, query);
  }

  @Get('me/team-members')
  @ApiOperation({
    operationId: 'PlanGraphPublicController_getMeTeamMembers',
    summary: 'GET /api/v1/me/team-members',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MyTeamMemberDto, { page: true })
  @Header('Cache-Control', 'no-store')
  async getMeTeamMembers(@Req() req: HttpRequest, @Query() query: GraphReadQueryDto) {
    return this.invites.ownMembers(req.principal!, query, await this.settings.language(req));
  }

  @Get('teams/:id/shows')
  @Public()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_getteamShows',
    summary: 'GET /api/v1/teams/{id}/shows',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ShowPublicCardDto, { array: true })
  @ApiParam({ name: 'id', type: String })
  @ApiQuery({ name: 'lang', required: false, type: String })
  @Header('Cache-Control', 'no-store')
  async getteamShows(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.publicViews.teamShows(id, await this.settings.language(req));
  }

  @Get('shows/:id/links')
  @Public()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_getlinks',
    summary: 'GET /api/v1/shows/{id}/links',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ShowLinksDto)
  @ApiParam({ name: 'id', type: String })
  getlinks(@Param('id') id: string) {
    return this.relations.links(id);
  }

  @Get('manage/teams/:id/shows')
  @ApiOperation({
    operationId: 'PlanGraphPublicController_getManagedShows',
    summary: 'GET /api/v1/manage/teams/{id}/shows',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ShowDto, { array: true })
  @ApiParam({ name: 'id', type: String })
  getManagedShows(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.relations.teamShows(id, req.principal!);
  }

  @Get('manage/shows/:id/credits')
  @ApiOperation({
    operationId: 'PlanGraphPublicController_getManagedCredits',
    summary: 'GET /api/v1/manage/shows/{id}/credits',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CreditDto, { array: true })
  @ApiParam({ name: 'id', type: String })
  getManagedCredits(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.relations.credits(id, req.principal!);
  }

  @Post('shows/:id/music')
  @PlanMutation()
  @HttpCode(200)
  @ApiOperation({
    operationId: 'PlanGraphPublicController_postShowMusic',
    summary: 'POST /api/v1/shows/{id}/music',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ShowMusicDto)
  @ApiParam({ name: 'id', type: String })
  postShowMusic(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: ShowMusicInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.relations.music(req.principal!, id, input, auditActor(req)),
    );
  }

  @Delete('shows/:id/music/:musicId')
  @PlanMutation()
  @HttpCode(200)
  @ApiOperation({
    operationId: 'PlanGraphPublicController_deleteShowMusic',
    summary: 'DELETE /api/v1/shows/{id}/music/{musicId}',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PlanOkDto)
  @ApiParam({ name: 'id', type: String })
  @ApiParam({ name: 'musicId', type: String })
  deleteShowMusic(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Param('musicId') musicId: string,
  ) {
    return planWrite(this.idem, req, () =>
      this.relations.removeMusic(req.principal!, id, musicId, auditActor(req)),
    );
  }
}
