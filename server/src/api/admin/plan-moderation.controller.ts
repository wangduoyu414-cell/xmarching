import {
  Body,
  Controller,
  Delete,
  Get,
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
import { CommunityModeration } from '../../domain/ecosystem/moderation';
import {
  AppealDto,
  CommunityReportDto,
  GovernanceStatsDto,
  ModerationCaseDto,
  ModerationDecisionInputDto,
  ModerationKeywordDto,
  ModerationKeywordInputDto,
  ModerationKeywordPatchDto,
  SanctionDto,
} from '../../domain/ecosystem/moderation.dto';
import {
  PlanDecisionDto,
  PlanListQueryDto,
  PlanOkDto,
  PlanReasonDto,
} from '../../domain/ecosystem/shared.dto';
@ApiTags('Plan · moderation · admin')
@AdminAudience()
@Controller('/api/admin/v1')
export class PlanModerationAdminController {
  constructor(
    private readonly moderation: CommunityModeration,
    private readonly idem: Idempotency,
  ) {}
  @Get('appeals')
  @RequirePermissions('ecosystem_moderation:read')
  @ApiOperation({
    operationId: 'PlanModerationAdminController_getAppeals',
    summary: 'GET /appeals',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(AppealDto, { page: true })
  getAppeals(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.moderation.list(req.principal!, 'appeals', query);
  }
  @Get('appeals/:id')
  @RequirePermissions('ecosystem_moderation:read')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanModerationAdminController_getAppealsId',
    summary: 'GET /appeals/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(AppealDto)
  getAppealsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.moderation.detail(req.principal!, 'appeals', id);
  }
  @Get('reports')
  @RequirePermissions('ecosystem_moderation:read')
  @ApiOperation({
    operationId: 'PlanModerationAdminController_getReports',
    summary: 'GET /reports',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CommunityReportDto, { page: true })
  getReports(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.moderation.list(req.principal!, 'reports', query);
  }
  @Get('reports/:id')
  @RequirePermissions('ecosystem_moderation:read')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanModerationAdminController_getReportsId',
    summary: 'GET /reports/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CommunityReportDto)
  getReportsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.moderation.detail(req.principal!, 'reports', id);
  }
  @Get('sanctions')
  @RequirePermissions('ecosystem_moderation:read')
  @ApiOperation({
    operationId: 'PlanModerationAdminController_getSanctions',
    summary: 'GET /sanctions',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(SanctionDto, { page: true })
  getSanctions(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.moderation.list(req.principal!, 'sanctions', query);
  }
  @Get('sanctions/:id')
  @RequirePermissions('ecosystem_moderation:read')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanModerationAdminController_getSanctionsId',
    summary: 'GET /sanctions/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(SanctionDto)
  getSanctionsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.moderation.detail(req.principal!, 'sanctions', id);
  }
  @Get('moderation/cases')
  @RequirePermissions('ecosystem_moderation:read')
  @ApiOperation({
    operationId: 'PlanModerationAdminController_getModerationCases',
    summary: 'GET /moderation/cases',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ModerationCaseDto, { page: true })
  getModerationCases(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.moderation.list(req.principal!, 'cases', query);
  }
  @Get('moderation/cases/:id')
  @RequirePermissions('ecosystem_moderation:read')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanModerationAdminController_getModerationCasesId',
    summary: 'GET /moderation/cases/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ModerationCaseDto)
  getModerationCasesId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.moderation.detail(req.principal!, 'cases', id);
  }
  @Get('moderation/keywords')
  @RequirePermissions('ecosystem_moderation:read')
  @ApiOperation({
    operationId: 'PlanModerationAdminController_getModerationKeywords',
    summary: 'GET /moderation/keywords',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ModerationKeywordDto, { page: true })
  getModerationKeywords(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.moderation.list(req.principal!, 'keywords', query);
  }
  @Get('moderation/keywords/:id')
  @RequirePermissions('ecosystem_moderation:read')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanModerationAdminController_getModerationKeywordsId',
    summary: 'GET /moderation/keywords/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ModerationKeywordDto)
  getModerationKeywordsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.moderation.detail(req.principal!, 'keywords', id);
  }
  @Get('governance-stats')
  @RequirePermissions('ecosystem_moderation:read')
  @ApiOperation({
    operationId: 'PlanModerationAdminController_getGovernanceStats',
    summary: 'GET /governance-stats',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(GovernanceStatsDto)
  getGovernanceStats(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.moderation.stats(req.principal!, query);
  }
  @Post('moderation/keywords')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_moderation:write')
  @ApiOperation({
    operationId: 'PlanModerationAdminController_postModerationKeywords',
    summary: 'POST /moderation/keywords',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ModerationKeywordDto)
  postModerationKeywords(@Req() req: HttpRequest, @Body() input: ModerationKeywordInputDto) {
    return planWrite(this.idem, req, () =>
      this.moderation.keyword(req.principal!, input, auditActor(req)),
    );
  }
  @Patch('moderation/keywords/:id')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_moderation:write')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanModerationAdminController_patchModerationKeywordsId',
    summary: 'PATCH /moderation/keywords/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ModerationKeywordDto)
  patchModerationKeywordsId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: ModerationKeywordPatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.moderation.keyword(req.principal!, input, auditActor(req), id),
    );
  }
  @Delete('moderation/keywords/:id')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_moderation:write')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanModerationAdminController_deleteModerationKeywordsId',
    summary: 'DELETE /moderation/keywords/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PlanOkDto)
  deleteModerationKeywordsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return planWrite(this.idem, req, () =>
      this.moderation.removeKeyword(req.principal!, id, auditActor(req)),
    );
  }
  @Post('moderation/cases/:id/decide')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_moderation:write')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanModerationAdminController_postModerationCasesIdDecide',
    summary: 'POST /moderation/cases/:id/decide',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ModerationCaseDto)
  postModerationCasesIdDecide(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: ModerationDecisionInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.moderation.decide(req.principal!, id, input, auditActor(req)),
    );
  }
  @Post('appeals/:id/review')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_moderation:write')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanModerationAdminController_postAppealsIdReview',
    summary: 'POST /appeals/:id/review',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(AppealDto)
  postAppealsIdReview(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanDecisionDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.moderation.reviewAppeal(req.principal!, id, input, auditActor(req)),
    );
  }
  @Post('sanctions/:id/revoke')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_moderation:write')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanModerationAdminController_postSanctionsIdRevoke',
    summary: 'POST /sanctions/:id/revoke',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(SanctionDto)
  postSanctionsIdRevoke(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanReasonDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.moderation.revoke(req.principal!, id, input.reason, auditActor(req)),
    );
  }
}
