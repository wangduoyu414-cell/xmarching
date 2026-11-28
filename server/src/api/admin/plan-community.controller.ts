import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiExtension, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import { ApiDataResponse } from '../../common/openapi';
import { PlanMutation, planWrite } from '../../common/plan-mutation';
import { Idempotency } from '../../common/redis-tools';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { Clinics } from '../../domain/ecosystem/clinics';
import { Community } from '../../domain/ecosystem/community';
import { CommunityProgress } from '../../domain/ecosystem/community-progress';
import { CommunityTerms } from '../../domain/ecosystem/community-terms';
import {
  ClinicSessionDto,
  ClinicQueryDto,
  ClinicSubmissionDecisionDto,
  ClinicSubmissionDto,
  ClinicSessionInputDto,
  ClinicSessionPatchDto,
  CommunityDigestDto,
  CommunityPostDetailDto,
  CommunityPostDto,
  CommunityQueryDto,
  CommunityTermDto,
  CommunityTermInputDto,
  CommunityTermPatchDto,
  SpaceDto,
  SpaceInputDto,
  SpaceMemberDto,
  SpaceMemberInputDto,
  SpaceMemberPatchDto,
  SpacePatchDto,
  TrustLevelDto,
  TrustOverrideDto,
} from '../../domain/ecosystem/community.dto';
import { PlanDecisionDto, PlanListQueryDto, PlanOkDto } from '../../domain/ecosystem/shared.dto';
@ApiTags('Plan · community · admin')
@AdminAudience()
@Controller('/api/admin/v1')
export class PlanCommunityAdminController {
  constructor(
    private readonly community: Community,
    private readonly clinics: Clinics,
    private readonly progress: CommunityProgress,
    private readonly terms: CommunityTerms,
    private readonly idem: Idempotency,
  ) {}
  @Get('spaces')
  @RequirePermissions('ecosystem_community:read')
  @ApiOperation({ operationId: 'PlanCommunityAdminController_getSpaces', summary: 'GET /spaces' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(SpaceDto, { page: true })
  getSpaces(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.community.spaces(req.principal!, query);
  }
  @Get('community-posts')
  @RequirePermissions('ecosystem_community:read')
  @ApiOperation({
    operationId: 'PlanCommunityAdminController_getCommunityPosts',
    summary: 'GET /community-posts',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CommunityPostDto, { page: true })
  getCommunityPosts(@Req() req: HttpRequest, @Query() query: CommunityQueryDto) {
    return this.community.list(req.principal!, query);
  }
  @Get('spaces/:id/members')
  @RequirePermissions('ecosystem_community:read')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanCommunityAdminController_getSpacesIdMembers',
    summary: 'GET /spaces/:id/members',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(SpaceMemberDto, { page: true })
  getSpacesIdMembers(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Query() query: PlanListQueryDto,
  ) {
    return this.community.members(req.principal!, id, query);
  }
  @Get('trust-levels')
  @RequirePermissions('ecosystem_community:read')
  @ApiOperation({
    operationId: 'PlanCommunityAdminController_getTrustLevels',
    summary: 'GET /trust-levels',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(TrustLevelDto, { page: true })
  getTrustLevels(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.progress.trusts(req.principal!, query);
  }
  @Get('community-digests')
  @RequirePermissions('ecosystem_community:read')
  @ApiOperation({
    operationId: 'PlanCommunityAdminController_getCommunityDigests',
    summary: 'GET /community-digests',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CommunityDigestDto, { page: true })
  getCommunityDigests(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.progress.digests(req.principal!, query);
  }
  @Get('spaces/:id')
  @RequirePermissions('ecosystem_community:read')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanCommunityAdminController_getSpacesId',
    summary: 'GET /spaces/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(SpaceDto)
  getSpacesId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.community.space(req.principal!, id);
  }
  @Get('community-posts/:id')
  @RequirePermissions('ecosystem_community:read')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanCommunityAdminController_getCommunityPostsId',
    summary: 'GET /community-posts/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CommunityPostDetailDto)
  getCommunityPostsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.community.detail(req.principal!, id);
  }
  @Get('trust-levels/:id')
  @RequirePermissions('ecosystem_community:read')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanCommunityAdminController_getTrustLevelsId',
    summary: 'GET /trust-levels/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(TrustLevelDto)
  getTrustLevelsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.progress.getTrust(req.principal!, id);
  }
  @Get('community-digests/:id')
  @RequirePermissions('ecosystem_community:read')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanCommunityAdminController_getCommunityDigestsId',
    summary: 'GET /community-digests/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CommunityDigestDto)
  getCommunityDigestsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.progress.digests(req.principal!, { page: 1, pageSize: 20 }, id);
  }
  @Post('spaces')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_community:write')
  @ApiOperation({ operationId: 'PlanCommunityAdminController_postSpaces', summary: 'POST /spaces' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(SpaceDto)
  postSpaces(@Req() req: HttpRequest, @Body() input: SpaceInputDto) {
    return planWrite(this.idem, req, () =>
      this.community.saveSpace(req.principal!, input, auditActor(req)),
    );
  }
  @Patch('spaces/:id')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_community:write')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanCommunityAdminController_patchSpacesId',
    summary: 'PATCH /spaces/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(SpaceDto)
  patchSpacesId(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: SpacePatchDto) {
    return planWrite(this.idem, req, () =>
      this.community.saveSpace(req.principal!, input, auditActor(req), id),
    );
  }
  @Post('spaces/:id/members')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_community:write')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanCommunityAdminController_postSpacesIdMembers',
    summary: 'POST /spaces/:id/members',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(SpaceMemberDto)
  postSpacesIdMembers(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: SpaceMemberInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.community.member(req.principal!, id, input, auditActor(req)),
    );
  }
  @Patch('spaces/:id/members/:memberId')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_community:write')
  @ApiParam({ name: 'id', type: String })
  @ApiParam({ name: 'memberId', type: String })
  @ApiOperation({
    operationId: 'PlanCommunityAdminController_patchSpacesIdMembers',
    summary: 'PATCH /spaces/:id/members/:memberId',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(SpaceMemberDto)
  patchSpacesIdMembers(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Param('memberId') memberId: string,
    @Body() input: SpaceMemberPatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.community.member(req.principal!, id, input, auditActor(req), memberId),
    );
  }
  @Patch('trust-levels/:id')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_community:write')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanCommunityAdminController_patchTrustLevelsId',
    summary: 'PATCH /trust-levels/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(TrustLevelDto)
  patchTrustLevelsId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: TrustOverrideDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.progress.override(req.principal!, id, input, auditActor(req)),
    );
  }
  @Post('community-digests/:id/review')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_community:write')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanCommunityAdminController_postCommunityDigestsIdReview',
    summary: 'POST /community-digests/:id/review',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CommunityDigestDto)
  postCommunityDigestsIdReview(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanDecisionDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.progress.approveDigest(req.principal!, id, input, auditActor(req)),
    );
  }
  @Get('clinic-sessions')
  @RequirePermissions('ecosystem_community:read')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanCommunityAdminController_getClinicSessions',
    summary: 'GET /clinic-sessions',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ClinicSessionDto, { page: true })
  getClinicSessions(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.clinics.sessions(req.principal!, query);
  }

  @Post('clinic-sessions')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_community:write')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanCommunityAdminController_postClinicSessions',
    summary: 'POST /clinic-sessions',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ClinicSessionDto)
  postClinicSessions(@Req() req: HttpRequest, @Body() input: ClinicSessionInputDto) {
    return planWrite(this.idem, req, () =>
      this.clinics.saveSession(req.principal!, input, auditActor(req)),
    );
  }

  @Get('community-terms')
  @ApiOperation({
    operationId: 'PlanCommunityAdminController_getCommunityTerms',
    summary: 'GET /api/admin/v1/community-terms',
    description: '术语修改后排队刷新搜索；版本、权限与审计沿用统一规则。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_community:read')
  @ApiDataResponse(CommunityTermDto, { page: true })
  getCommunityTerms(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.terms.list(req.principal!, query);
  }

  @Post('community-terms')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanCommunityAdminController_postCommunityTerms',
    summary: 'POST /api/admin/v1/community-terms',
    description: '术语修改后排队刷新搜索；版本、权限与审计沿用统一规则。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_community:write')
  @HttpCode(200)
  @ApiDataResponse(CommunityTermDto)
  @TransactionalAudit()
  postCommunityTerms(@Req() req: HttpRequest, @Body() input: CommunityTermInputDto) {
    return planWrite(this.idem, req, () => this.terms.save(req.principal!, input, auditActor(req)));
  }

  @Delete('clinic-sessions/:id')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_community:write')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanCommunityAdminController_deleteClinicSessionsId',
    summary: 'DELETE /clinic-sessions/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PlanOkDto)
  deleteClinicSessionsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return planWrite(this.idem, req, () =>
      this.clinics.removeSession(req.principal!, id, auditActor(req)),
    );
  }

  @Get('clinic-sessions/:id')
  @RequirePermissions('ecosystem_community:read')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanCommunityAdminController_getClinicSessionsId',
    summary: 'GET /clinic-sessions/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ClinicSessionDto)
  getClinicSessionsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.clinics.session(req.principal!, id);
  }

  @Patch('clinic-sessions/:id')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_community:write')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanCommunityAdminController_patchClinicSessionsId',
    summary: 'PATCH /clinic-sessions/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ClinicSessionDto)
  patchClinicSessionsId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: ClinicSessionPatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.clinics.saveSession(req.principal!, input, auditActor(req), id),
    );
  }

  @Delete('community-terms/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanCommunityAdminController_deleteCommunityTermsId',
    summary: 'DELETE /api/admin/v1/community-terms/{id}',
    description: '术语修改后排队刷新搜索；版本、权限与审计沿用统一规则。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_community:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PlanOkDto)
  @TransactionalAudit()
  deleteCommunityTermsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return planWrite(this.idem, req, () => this.terms.remove(req.principal!, id, auditActor(req)));
  }

  @Get('community-terms/:id')
  @ApiOperation({
    operationId: 'PlanCommunityAdminController_getCommunityTermsId',
    summary: 'GET /api/admin/v1/community-terms/{id}',
    description: '术语修改后排队刷新搜索；版本、权限与审计沿用统一规则。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_community:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(CommunityTermDto)
  getCommunityTermsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.terms.detail(req.principal!, id);
  }

  @Patch('community-terms/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanCommunityAdminController_patchCommunityTermsId',
    summary: 'PATCH /api/admin/v1/community-terms/{id}',
    description: '术语修改后排队刷新搜索；版本、权限与审计沿用统一规则。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_community:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(CommunityTermDto)
  @TransactionalAudit()
  patchCommunityTermsId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: CommunityTermPatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.terms.save(req.principal!, input, auditActor(req), id),
    );
  }
  @Get('clinic-submissions')
  @RequirePermissions('ecosystem_community:read')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanCommunityAdminController_getClinicSubmissions',
    summary: 'GET /clinic-submissions',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ClinicSubmissionDto, { page: true })
  getClinicSubmissions(@Req() req: HttpRequest, @Query() query: ClinicQueryDto) {
    return this.clinics.submissions(req.principal, query);
  }

  @Get('clinic-submissions/:id')
  @RequirePermissions('ecosystem_community:read')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanCommunityAdminController_getClinicSubmissionsId',
    summary: 'GET /clinic-submissions/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ClinicSubmissionDto)
  getClinicSubmissionsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.clinics.submission(req.principal, id);
  }

  @Post('clinic-submissions/:id/review')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_community:write')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanCommunityAdminController_reviewClinicSubmission',
    summary: 'POST /clinic-submissions/:id/review',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ClinicSubmissionDto)
  reviewClinicSubmission(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: ClinicSubmissionDecisionDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.clinics.decide(req.principal!, id, input, auditActor(req)),
    );
  }
}
