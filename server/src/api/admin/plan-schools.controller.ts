import {
  Controller,
  Body,
  Query,
  Req,
  Param,
  Get,
  Post,
  Patch,
  Delete,
  HttpCode,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension, ApiParam } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import { Idempotency } from '../../common/redis-tools';
import { PlanMutation, planWrite } from '../../common/plan-mutation';
import { EcosystemSchools } from '../../domain/ecosystem/schools';
import { TeamInvites } from '../../domain/ecosystem/team-invites';
import { Guardians } from '../../domain/ecosystem/guardians';
import {
  GuardianBindingDto,
  SchoolAffiliationDto,
  SchoolDto,
  SchoolInputDto,
  SchoolImportInputDto,
  SchoolImportResultDto,
  SchoolMergeInputDto,
  SchoolPatchDto,
  SchoolRequestDto,
  SchoolReviewDto,
  SchoolTeamDto,
  TeamInviteCreateDto,
  TeamInviteDto,
} from '../../domain/ecosystem/schools.dto';
import {
  TeamMemberInputDto,
  TeamMemberPatchDto,
  TeamMemberDto,
} from '../../domain/ecosystem/graph.dto';
import {
  PlanListQueryDto,
  PlanReasonDto,
  PlanDecisionDto,
  PlanOkDto,
} from '../../domain/ecosystem/shared.dto';
@ApiTags('Plan · schools · admin')
@AdminAudience()
@Controller('/api/admin/v1')
export class PlanSchoolsAdminController {
  constructor(
    private readonly schools: EcosystemSchools,
    private readonly invites: TeamInvites,
    private readonly guardians: Guardians,
    private readonly idem: Idempotency,
  ) {}
  @Get('schools')
  @RequirePermissions('ecosystem_schools:read')
  @ApiOperation({
    operationId: 'PlanSchoolsAdminController_getSchools',
    summary: 'GET /api/admin/v1/schools',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(SchoolDto, { page: true })
  async getSchools(@Query() query: PlanListQueryDto) {
    return this.schools.list(query, true);
  }
  @Post('schools')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @RequirePermissions('ecosystem_schools:write')
  @ApiOperation({
    operationId: 'PlanSchoolsAdminController_postSchools',
    summary: 'POST /api/admin/v1/schools',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(SchoolDto)
  async postSchools(@Body() input: SchoolInputDto, @Req() req: HttpRequest) {
    return planWrite(this.idem, req, () =>
      this.schools.save(req.principal!, input, auditActor(req)),
    );
  }
  @Post('schools/import')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @RequirePermissions('ecosystem_schools:write')
  @ApiOperation({
    operationId: 'PlanSchoolsAdminController_postSchoolsImport',
    summary: 'Import the bundled 2026 Beijing high-school list; retain existing operator edits.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(SchoolImportResultDto)
  async importSchools(@Body() input: SchoolImportInputDto, @Req() req: HttpRequest) {
    return planWrite(this.idem, req, () =>
      this.schools.importBeijing(req.principal!, input.reason, auditActor(req)),
    );
  }
  @Get('schools/:id')
  @RequirePermissions('ecosystem_schools:read')
  @ApiOperation({
    operationId: 'PlanSchoolsAdminController_getSchoolsId',
    summary: 'GET /api/admin/v1/schools/:id',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(SchoolDto)
  async getSchoolsId(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.schools.detail(req.principal!, id);
  }
  @Patch('schools/:id')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @RequirePermissions('ecosystem_schools:write')
  @ApiOperation({
    operationId: 'PlanSchoolsAdminController_patchSchoolsId',
    summary: 'PATCH /api/admin/v1/schools/:id',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(SchoolDto)
  async patchSchoolsId(
    @Param('id') id: string,
    @Body() input: SchoolPatchDto,
    @Req() req: HttpRequest,
  ) {
    return planWrite(this.idem, req, () =>
      this.schools.save(req.principal!, input, auditActor(req), id),
    );
  }
  @Post('schools/merge')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @RequirePermissions('ecosystem_schools:write')
  @ApiOperation({
    operationId: 'PlanSchoolsAdminController_postSchoolsMerge',
    summary: 'POST /api/admin/v1/schools/merge',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(SchoolDto)
  async postSchoolsMerge(@Body() input: SchoolMergeInputDto, @Req() req: HttpRequest) {
    return planWrite(this.idem, req, () =>
      this.schools.merge(req.principal!, input, auditActor(req)),
    );
  }
  @Get('school-requests')
  @RequirePermissions('ecosystem_schools:read')
  @ApiOperation({
    operationId: 'PlanSchoolsAdminController_getSchoolRequests',
    summary: 'GET /api/admin/v1/school-requests',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(SchoolRequestDto, { page: true })
  async getSchoolRequests(@Query() query: PlanListQueryDto, @Req() req: HttpRequest) {
    return this.schools.requests(req.principal!, query);
  }
  @Get('school-requests/:id')
  @RequirePermissions('ecosystem_schools:read')
  @ApiOperation({
    operationId: 'PlanSchoolsAdminController_getSchoolRequestsId',
    summary: 'GET /api/admin/v1/school-requests/:id',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(SchoolRequestDto)
  async getSchoolRequestsId(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.schools.requestDetail(req.principal!, id);
  }
  @Post('school-requests/:id/review')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @RequirePermissions('ecosystem_schools:write')
  @ApiOperation({
    operationId: 'PlanSchoolsAdminController_postSchoolRequestsIdReview',
    summary: 'POST /api/admin/v1/school-requests/:id/review',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(SchoolRequestDto)
  async postSchoolRequestsIdReview(
    @Param('id') id: string,
    @Body() input: SchoolReviewDto,
    @Req() req: HttpRequest,
  ) {
    return planWrite(this.idem, req, () =>
      this.schools.reviewRequest(req.principal!, id, input, auditActor(req)),
    );
  }
  @Get('schools/:id/affiliations')
  @RequirePermissions('ecosystem_schools:read')
  @ApiOperation({
    operationId: 'PlanSchoolsAdminController_getSchoolsIdAffiliations',
    summary: 'GET /api/admin/v1/schools/:id/affiliations',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(SchoolAffiliationDto, { page: true })
  async getSchoolsIdAffiliations(
    @Param('id') id: string,
    @Query() query: PlanListQueryDto,
    @Req() req: HttpRequest,
  ) {
    return this.schools.affiliations(req.principal!, query, id);
  }
  @Post('school-affiliations/:id/review')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @RequirePermissions('ecosystem_schools:write')
  @ApiOperation({
    operationId: 'PlanSchoolsAdminController_postSchoolAffiliationsIdReview',
    summary: 'POST /api/admin/v1/school-affiliations/:id/review',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(SchoolAffiliationDto)
  async postSchoolAffiliationsIdReview(
    @Param('id') id: string,
    @Body() input: PlanDecisionDto,
    @Req() req: HttpRequest,
  ) {
    return planWrite(this.idem, req, () =>
      this.schools.reviewAffiliation(
        req.principal!,
        id,
        input.decision,
        input.reason ?? '后台审核',
        auditActor(req),
        input.version,
      ),
    );
  }
  @Get('schools/:id/teams')
  @RequirePermissions('ecosystem_schools:read')
  @ApiOperation({
    operationId: 'PlanSchoolsAdminController_getSchoolsIdTeams',
    summary: 'GET /api/admin/v1/schools/:id/teams',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(SchoolTeamDto, { array: true })
  async getSchoolsIdTeams(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.schools.teams(req.principal!, id);
  }
  @Get('schools/teams/:id/invites')
  @RequirePermissions('ecosystem_schools:read')
  @ApiOperation({
    operationId: 'PlanSchoolsAdminController_getSchoolsTeamsIdInvites',
    summary: 'GET /api/admin/v1/schools/teams/:id/invites',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(TeamInviteDto, { page: true })
  async getSchoolsTeamsIdInvites(
    @Param('id') id: string,
    @Query() query: PlanListQueryDto,
    @Req() req: HttpRequest,
  ) {
    return this.invites.list(req.principal!, id, query);
  }
  @Post('schools/teams/:id/invites')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @RequirePermissions('ecosystem_schools:write')
  @ApiOperation({
    operationId: 'PlanSchoolsAdminController_postSchoolsTeamsIdInvites',
    summary: 'POST /api/admin/v1/schools/teams/:id/invites',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(TeamInviteDto)
  async postSchoolsTeamsIdInvites(
    @Param('id') id: string,
    @Body() input: TeamInviteCreateDto,
    @Req() req: HttpRequest,
  ) {
    return planWrite(this.idem, req, () =>
      this.invites.create(req.principal!, id, input, auditActor(req)),
    );
  }
  @Delete('schools/invites/:id')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @RequirePermissions('ecosystem_schools:write')
  @ApiOperation({
    operationId: 'PlanSchoolsAdminController_deleteSchoolsInvitesId',
    summary: 'DELETE /api/admin/v1/schools/invites/:id',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PlanOkDto)
  async deleteSchoolsInvitesId(@Param('id') id: string, @Req() req: HttpRequest) {
    return planWrite(this.idem, req, () =>
      this.invites.revoke(req.principal!, id, auditActor(req)),
    );
  }
  @Get('schools/teams/:id/members')
  @RequirePermissions('ecosystem_schools:read')
  @ApiOperation({
    operationId: 'PlanSchoolsAdminController_getSchoolsTeamsIdMembers',
    summary: 'GET /api/admin/v1/schools/teams/:id/members',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(TeamMemberDto, { page: true })
  async getSchoolsTeamsIdMembers(
    @Param('id') id: string,
    @Query() query: PlanListQueryDto,
    @Req() req: HttpRequest,
  ) {
    return this.invites.members(req.principal!, id, query);
  }
  @Post('schools/members/:id/confirm')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @RequirePermissions('ecosystem_schools:write')
  @ApiOperation({
    operationId: 'PlanSchoolsAdminController_postSchoolsMembersIdConfirm',
    summary: 'POST /api/admin/v1/schools/members/:id/confirm',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(TeamMemberDto)
  async postSchoolsMembersIdConfirm(
    @Param('id') id: string,
    @Body() input: PlanReasonDto,
    @Req() req: HttpRequest,
  ) {
    return planWrite(this.idem, req, () =>
      this.invites.decision(req.principal!, id, 'CONFIRM', input.reason, auditActor(req)),
    );
  }
  @Post('schools/members/:id/reject')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @RequirePermissions('ecosystem_schools:write')
  @ApiOperation({
    operationId: 'PlanSchoolsAdminController_postSchoolsMembersIdReject',
    summary: 'POST /api/admin/v1/schools/members/:id/reject',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(TeamMemberDto)
  async postSchoolsMembersIdReject(
    @Param('id') id: string,
    @Body() input: PlanReasonDto,
    @Req() req: HttpRequest,
  ) {
    return planWrite(this.idem, req, () =>
      this.invites.decision(req.principal!, id, 'REJECT', input.reason, auditActor(req)),
    );
  }
  @Post('schools/members/:id/remove')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @RequirePermissions('ecosystem_schools:write')
  @ApiOperation({
    operationId: 'PlanSchoolsAdminController_postSchoolsMembersIdRemove',
    summary: 'POST /api/admin/v1/schools/members/:id/remove',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(TeamMemberDto)
  async postSchoolsMembersIdRemove(
    @Param('id') id: string,
    @Body() input: PlanReasonDto,
    @Req() req: HttpRequest,
  ) {
    return planWrite(this.idem, req, () =>
      this.invites.decision(req.principal!, id, 'LEAVE', input.reason, auditActor(req)),
    );
  }
  @Get('guardian-bindings')
  @RequirePermissions('ecosystem_schools:read')
  @ApiOperation({
    operationId: 'PlanSchoolsAdminController_getGuardianBindings',
    summary: 'GET /api/admin/v1/guardian-bindings',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(GuardianBindingDto, { page: true })
  async getGuardianBindings(@Query() query: PlanListQueryDto, @Req() req: HttpRequest) {
    return this.guardians.bindings(req.principal!, query);
  }
  @Post('guardian-bindings/:id/revoke')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @RequirePermissions('ecosystem_schools:write')
  @ApiOperation({
    operationId: 'PlanSchoolsAdminController_postGuardianBindingsIdRevoke',
    summary: 'POST /api/admin/v1/guardian-bindings/:id/revoke',
    description:
      'School scope authorization, atomic state transitions and feature defaults are enforced.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PlanOkDto)
  async postGuardianBindingsIdRevoke(
    @Param('id') id: string,
    @Body() input: PlanReasonDto,
    @Req() req: HttpRequest,
  ) {
    return planWrite(this.idem, req, () =>
      this.guardians.revoke(req.principal!, id, input.reason, auditActor(req)),
    );
  }
  @Post('schools/teams/:id/members')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @RequirePermissions('ecosystem_schools:write')
  @ApiOperation({
    operationId: 'PlanSchoolsAdminController_postTeamMember',
    summary: 'POST /api/admin/v1/schools/teams/{id}/members',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(TeamMemberDto)
  @ApiParam({ name: 'id', type: String })
  postTeamMember(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: TeamMemberInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.invites.saveMember(req.principal!, id, input, auditActor(req)),
    );
  }

  @Patch('schools/members/:itemId')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @RequirePermissions('ecosystem_schools:write')
  @ApiOperation({
    operationId: 'PlanSchoolsAdminController_patchTeamMember',
    summary: 'PATCH /api/admin/v1/schools/members/{itemId}',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(TeamMemberDto)
  @ApiParam({ name: 'itemId', type: String })
  patchTeamMember(
    @Req() req: HttpRequest,
    @Param('itemId') id: string,
    @Body() input: TeamMemberPatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.invites.saveMember(req.principal!, undefined, input, auditActor(req), id),
    );
  }
}
