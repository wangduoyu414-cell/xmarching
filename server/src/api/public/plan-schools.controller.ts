import { TeamRehearsals } from '../../domain/ecosystem/rehearsals';
import {
  RehearsalBoardDto,
  RehearsalPlanDto,
  RollCallDto,
  RehearsalReplyDto,
} from '../../domain/ecosystem/rehearsals.dto';
import { Settings } from '../../domain/site/settings';
import { Controller, Body, Query, Req, Param, Get, Post, Delete, HttpCode } from '@nestjs/common';
import { ApiQuery, ApiTags, ApiOperation, ApiExtension, ApiParam } from '@nestjs/swagger';
import { Public } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import { Idempotency, RateLimit } from '../../common/redis-tools';
import { PlanMutation, planWrite } from '../../common/plan-mutation';
import { EcosystemSchools } from '../../domain/ecosystem/schools';
import { TeamInvites } from '../../domain/ecosystem/team-invites';
import { Guardians } from '../../domain/ecosystem/guardians';
import {
  ChildWeeklyDto,
  SchoolAffiliationQueryDto,
  ManagedTeamMemberQueryDto,
  GuardianBindInputDto,
  GuardianBindingDto,
  GuardianChildDto,
  GuardianConsentInputDto,
  GuardianInvitationDto,
  GuardianInvitationInputDto,
  GuardianRequestDto,
  SchoolAffiliationDto,
  SchoolAffiliationInputDto,
  SchoolDto,
  SchoolRequestDto,
  SchoolRequestInputDto,
  SchoolReviewDto,
  SchoolTeamDto,
  TeamInviteCreateDto,
  TeamInviteDto,
  TeamInviteLandingDto,
} from '../../domain/ecosystem/schools.dto';
import { TeamMemberDto, TeamJoinInputDto } from '../../domain/ecosystem/graph.dto';
import { PlanListQueryDto, PlanReasonDto, PlanOkDto } from '../../domain/ecosystem/shared.dto';
@ApiTags('Plan · schools · public')
@Controller('/api/v1')
export class PlanSchoolsPublicController {
  constructor(
    private readonly settings: Settings,
    private readonly rehearsals: TeamRehearsals,
    private readonly schools: EcosystemSchools,
    private readonly invites: TeamInvites,
    private readonly guardians: Guardians,
    private readonly idem: Idempotency,
    private readonly rate: RateLimit,
  ) {}
  @Get('teams/:id/rehearsals')
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_myRehearsals',
    summary: 'GET /api/v1/teams/:id/rehearsals',
    description:
      'Team-specific access. Participants can only read and reply to their own current assignments.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(RehearsalBoardDto)
  @ApiQuery({ name: 'focus', required: false, type: String })
  async myRehearsals(
    @Param('id') id: string,
    @Req() req: HttpRequest,
    @Query('focus') focus?: string,
  ) {
    return this.rehearsals.board(req.principal!, id, false, focus);
  }
  @Get('manage/teams/:id/rehearsals')
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_manageRehearsals',
    summary: 'GET /api/v1/manage/teams/:id/rehearsals',
    description:
      'Team-specific access. Participants can only read and reply to their own current assignments.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(RehearsalBoardDto)
  async manageRehearsals(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.rehearsals.board(req.principal!, id, true);
  }
  @Post('manage/teams/:id/rehearsals')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_saveRehearsal',
    summary: 'POST /api/v1/manage/teams/:id/rehearsals',
    description:
      'Team-specific access. Participants can only read and reply to their own current assignments.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PlanOkDto)
  async saveRehearsal(
    @Param('id') id: string,
    @Body() input: RehearsalPlanDto,
    @Req() req: HttpRequest,
  ) {
    await this.rate.check('school:saveRehearsal:' + req.principal!.id, 90, 3600000);
    return planWrite(this.idem, req, () =>
      this.rehearsals.plan(req.principal!, id, input, auditActor(req)),
    );
  }
  @Post('teams/:id/rehearsals/:session/reply')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_replyRehearsal',
    summary: 'POST /api/v1/teams/:id/rehearsals/:session/reply',
    description:
      'Team-specific access. Participants can only read and reply to their own current assignments.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiParam({ name: 'session', type: String })
  @ApiDataResponse(PlanOkDto)
  async replyRehearsal(
    @Param('id') id: string,
    @Param('session') session: string,
    @Body() input: RehearsalReplyDto,
    @Req() req: HttpRequest,
  ) {
    await this.rate.check('school:replyRehearsal:' + req.principal!.id, 90, 3600000);
    return planWrite(this.idem, req, () =>
      this.rehearsals.respond(req.principal!, id, session, input, auditActor(req)),
    );
  }
  @Post('manage/teams/:id/rehearsals/:session/roll-call')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_rollCall',
    summary: 'POST /api/v1/manage/teams/:id/rehearsals/:session/roll-call',
    description:
      'Team-specific access. Participants can only read and reply to their own current assignments.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiParam({ name: 'session', type: String })
  @ApiDataResponse(PlanOkDto)
  async rollCall(
    @Param('id') id: string,
    @Param('session') session: string,
    @Body() input: RollCallDto,
    @Req() req: HttpRequest,
  ) {
    await this.rate.check('school:rollCall:' + req.principal!.id, 1500, 3600000);
    return planWrite(this.idem, req, () =>
      this.rehearsals.respond(req.principal!, id, session, input, auditActor(req)),
    );
  }
  @Get('schools')
  @Public()
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_getSchools',
    summary: 'GET /api/v1/schools',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(SchoolDto, { page: true })
  async getSchools(@Query() query: PlanListQueryDto) {
    return this.schools.list(query);
  }
  @Post('school-requests')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_postSchoolRequests',
    summary: 'POST /api/v1/school-requests',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(SchoolRequestDto)
  async postSchoolRequests(@Body() input: SchoolRequestInputDto, @Req() req: HttpRequest) {
    await this.rate.check('school:postSchoolRequests:' + req.principal!.id, 30, 3600000);
    return planWrite(this.idem, req, () => this.schools.request(req.principal!, input));
  }
  @Get('me/school-requests')
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_getMeSchoolRequests',
    summary: 'GET /api/v1/me/school-requests',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(SchoolRequestDto, { page: true })
  async getMeSchoolRequests(@Query() query: PlanListQueryDto, @Req() req: HttpRequest) {
    return this.schools.requests(req.principal!, query, true);
  }
  @Get('manage/school-requests')
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_getManageSchoolRequests',
    summary: 'GET /api/v1/manage/school-requests',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(SchoolRequestDto, { page: true })
  async getManageSchoolRequests(@Query() query: PlanListQueryDto, @Req() req: HttpRequest) {
    return this.schools.requests(req.principal!, query);
  }
  @Post('manage/school-requests/:id/review')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_postManageSchoolRequestsIdReview',
    summary: 'POST /api/v1/manage/school-requests/:id/review',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(SchoolRequestDto)
  async postManageSchoolRequestsIdReview(
    @Param('id') id: string,
    @Body() input: SchoolReviewDto,
    @Req() req: HttpRequest,
  ) {
    await this.rate.check(
      'school:postManageSchoolRequestsIdReview:' + req.principal!.id,
      30,
      3600000,
    );
    return planWrite(this.idem, req, () =>
      this.schools.reviewRequest(req.principal!, id, input, auditActor(req)),
    );
  }
  @Get('me/school-affiliations')
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_getMeSchoolAffiliations',
    summary: 'GET /api/v1/me/school-affiliations',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(SchoolAffiliationDto, { array: true })
  async getMeSchoolAffiliations(@Req() req: HttpRequest) {
    return this.schools.affiliations(req.principal!);
  }
  @Post('me/school-affiliations')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_postMeSchoolAffiliations',
    summary: 'POST /api/v1/me/school-affiliations',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(SchoolAffiliationDto)
  async postMeSchoolAffiliations(
    @Body() input: SchoolAffiliationInputDto,
    @Req() req: HttpRequest,
  ) {
    await this.rate.check('school:postMeSchoolAffiliations:' + req.principal!.id, 30, 3600000);
    return planWrite(this.idem, req, () => this.schools.affiliate(req.principal!, input));
  }
  @Get('manage/schools/:id/affiliations')
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_getManageSchoolsIdAffiliations',
    summary: 'GET /api/v1/manage/schools/:id/affiliations',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(SchoolAffiliationDto, { page: true })
  async getManageSchoolsIdAffiliations(
    @Param('id') id: string,
    @Query() query: SchoolAffiliationQueryDto,
    @Req() req: HttpRequest,
  ) {
    return this.schools.affiliations(req.principal!, query, id);
  }
  @Get('manage/schools/:id/teams')
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_getManageSchoolsIdTeams',
    summary: 'GET /api/v1/manage/schools/:id/teams',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(SchoolTeamDto, { array: true })
  async getManageSchoolsIdTeams(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.schools.teams(req.principal!, id);
  }
  @Post('manage/affiliations/:id/approve')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_postManageAffiliationsIdApprove',
    summary: 'POST /api/v1/manage/affiliations/:id/approve',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(SchoolAffiliationDto)
  async postManageAffiliationsIdApprove(
    @Param('id') id: string,
    @Body() input: PlanReasonDto,
    @Req() req: HttpRequest,
  ) {
    await this.rate.check(
      'school:postManageAffiliationsIdApprove:' + req.principal!.id,
      30,
      3600000,
    );
    return planWrite(this.idem, req, () =>
      this.schools.reviewAffiliation(req.principal!, id, 'APPROVE', input.reason, auditActor(req)),
    );
  }
  @Post('manage/affiliations/:id/reject')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_postManageAffiliationsIdReject',
    summary: 'POST /api/v1/manage/affiliations/:id/reject',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(SchoolAffiliationDto)
  async postManageAffiliationsIdReject(
    @Param('id') id: string,
    @Body() input: PlanReasonDto,
    @Req() req: HttpRequest,
  ) {
    await this.rate.check(
      'school:postManageAffiliationsIdReject:' + req.principal!.id,
      30,
      3600000,
    );
    return planWrite(this.idem, req, () =>
      this.schools.reviewAffiliation(req.principal!, id, 'REJECT', input.reason, auditActor(req)),
    );
  }
  @Get('teams/:id/invites')
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_getTeamsIdInvites',
    summary: 'GET /api/v1/teams/:id/invites',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(TeamInviteDto, { page: true })
  async getTeamsIdInvites(
    @Param('id') id: string,
    @Query() query: PlanListQueryDto,
    @Req() req: HttpRequest,
  ) {
    return this.invites.list(req.principal!, id, query);
  }
  @Post('teams/:id/invites')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_postTeamsIdInvites',
    summary: 'POST /api/v1/teams/:id/invites',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(TeamInviteDto)
  async postTeamsIdInvites(
    @Param('id') id: string,
    @Body() input: TeamInviteCreateDto,
    @Req() req: HttpRequest,
  ) {
    await this.rate.check('school:postTeamsIdInvites:' + req.principal!.id, 30, 3600000);
    return planWrite(this.idem, req, () =>
      this.invites.create(req.principal!, id, input, auditActor(req)),
    );
  }
  @Get('invites/:idOrCode')
  @Public()
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_getInvitesCode',
    summary: 'GET /api/v1/invites/:idOrCode',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'idOrCode', type: String })
  @ApiDataResponse(TeamInviteLandingDto)
  async getInvitesCode(@Param('idOrCode') code: string) {
    return this.invites.landing(code);
  }
  @Delete('invites/:idOrCode')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_deleteInvitesId',
    summary: 'DELETE /api/v1/invites/:idOrCode',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'idOrCode', type: String })
  @ApiDataResponse(PlanOkDto)
  async deleteInvitesId(@Param('idOrCode') id: string, @Req() req: HttpRequest) {
    await this.rate.check('school:deleteInvitesId:' + req.principal!.id, 30, 3600000);
    return planWrite(this.idem, req, () =>
      this.invites.revoke(req.principal!, id, auditActor(req)),
    );
  }
  @Post('invites/:code/join')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_postInvitesCodeJoin',
    summary: 'POST /api/v1/invites/:code/join',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'code', type: String })
  @ApiDataResponse(TeamMemberDto)
  async postInvitesCodeJoin(
    @Param('code') code: string,
    @Body() input: TeamJoinInputDto,
    @Req() req: HttpRequest,
  ) {
    await this.rate.check('school:postInvitesCodeJoin:' + req.principal!.id, 30, 3600000);
    return planWrite(this.idem, req, () =>
      this.invites.join(req.principal!, code, input, auditActor(req)),
    );
  }
  @Get('manage/teams/:id/members')
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_getManageTeamsIdMembers',
    summary: 'GET /api/v1/manage/teams/:id/members',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(TeamMemberDto, { page: true })
  async getManageTeamsIdMembers(
    @Param('id') id: string,
    @Query() query: ManagedTeamMemberQueryDto,
    @Req() req: HttpRequest,
  ) {
    return this.invites.members(req.principal!, id, query, await this.settings.language(req));
  }
  @Post('me/guardian-invitations')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_postMeGuardianInvitations',
    summary: 'POST /api/v1/me/guardian-invitations',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(GuardianInvitationDto)
  async postMeGuardianInvitations(
    @Body() input: GuardianInvitationInputDto,
    @Req() req: HttpRequest,
  ) {
    await this.rate.check('school:postMeGuardianInvitations:' + req.principal!.id, 30, 3600000);
    return planWrite(this.idem, req, () => this.guardians.invitation(req.principal!, input));
  }
  @Post('me/children/bind')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_postMeChildrenBind',
    summary: 'POST /api/v1/me/children/bind',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(GuardianRequestDto)
  async postMeChildrenBind(@Body() input: GuardianBindInputDto, @Req() req: HttpRequest) {
    await this.rate.check('school:postMeChildrenBind:' + req.principal!.id, 30, 3600000);
    return planWrite(this.idem, req, () =>
      this.guardians.bind(req.principal!, input, auditActor(req)),
    );
  }
  @Get('me/children')
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_getMeChildren',
    summary: 'GET /api/v1/me/children',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(GuardianChildDto, { array: true })
  async getMeChildren(@Req() req: HttpRequest) {
    return this.guardians.children(req.principal!);
  }
  @Get('me/guardian-bindings')
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_getMeGuardianBindings',
    summary: 'GET /api/v1/me/guardian-bindings',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(GuardianBindingDto, { page: true })
  async getMeGuardianBindings(@Query() query: PlanListQueryDto, @Req() req: HttpRequest) {
    return this.guardians.bindings(req.principal!, query);
  }
  @Delete('me/guardian-bindings/:id')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_deleteMeGuardianBindingsId',
    summary: 'DELETE /api/v1/me/guardian-bindings/:id',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PlanOkDto)
  async deleteMeGuardianBindingsId(
    @Param('id') id: string,
    @Body() input: PlanReasonDto,
    @Req() req: HttpRequest,
  ) {
    await this.rate.check('school:deleteMeGuardianBindingsId:' + req.principal!.id, 30, 3600000);
    return planWrite(this.idem, req, () =>
      this.guardians.revoke(req.principal!, id, input.reason, auditActor(req)),
    );
  }
  @Get('me/guardian-requests')
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_getMeGuardianRequests',
    summary: 'GET /api/v1/me/guardian-requests',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(GuardianRequestDto, { array: true })
  async getMeGuardianRequests(@Req() req: HttpRequest) {
    return this.guardians.requests(req.principal!);
  }
  @Post('me/guardian-requests')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_postMeGuardianRequests',
    summary: 'POST /api/v1/me/guardian-requests',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(GuardianRequestDto)
  async postMeGuardianRequests(@Body() input: GuardianConsentInputDto, @Req() req: HttpRequest) {
    await this.rate.check('school:postMeGuardianRequests:' + req.principal!.id, 30, 3600000);
    return planWrite(this.idem, req, () => this.guardians.consent(req.principal!, input));
  }
  @Post('guardian-requests/:id/approve')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_postGuardianRequestsIdApprove',
    summary: 'POST /api/v1/guardian-requests/:id/approve',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(GuardianRequestDto)
  async postGuardianRequestsIdApprove(
    @Param('id') id: string,
    @Body() input: PlanReasonDto,
    @Req() req: HttpRequest,
  ) {
    await this.rate.check('school:postGuardianRequestsIdApprove:' + req.principal!.id, 30, 3600000);
    return planWrite(this.idem, req, () =>
      this.guardians.decide(req.principal!, id, true, input.reason, auditActor(req)),
    );
  }
  @Post('guardian-requests/:id/reject')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_postGuardianRequestsIdReject',
    summary: 'POST /api/v1/guardian-requests/:id/reject',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(GuardianRequestDto)
  async postGuardianRequestsIdReject(
    @Param('id') id: string,
    @Body() input: PlanReasonDto,
    @Req() req: HttpRequest,
  ) {
    await this.rate.check('school:postGuardianRequestsIdReject:' + req.principal!.id, 30, 3600000);
    return planWrite(this.idem, req, () =>
      this.guardians.decide(req.principal!, id, false, input.reason, auditActor(req)),
    );
  }
  @Get('me/children/:id/weekly')
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_getMeChildrenIdWeekly',
    summary: 'GET /api/v1/me/children/:id/weekly',
    description:
      'Approved active guardian binding and guardian.visibility.learningReport required. Reports the previous complete Monday–Sunday in Asia/Shanghai; weekFrom/weekTo are inclusive calendar dates. Learning enables check-ins, submissions and retained teacher feedback; analytics enables completion facts. Weekly study time is unavailable from playback position alone.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ChildWeeklyDto)
  async getMeChildrenIdWeekly(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.guardians.weekly(req.principal!, id);
  }
}
