import { auditActor, TransactionalAudit } from '../../common/audit';
import { IdentityAdministration } from '../../domain/ecosystem/identity-administration';
import { ScopeTreeNodeDto, ScopeAssigneeDto } from '../../domain/ecosystem/identity.dto';
import { HttpRequest } from '../../common/http';
import { Idempotency } from '../../common/redis-tools';
import { EcosystemFeatures } from '../../domain/ecosystem/features';
import { EcosystemIdentity } from '../../domain/ecosystem/identity';
import { PlanMutation, planWrite } from '../../common/plan-mutation';
import {
  Controller,
  Body,
  Query,
  Req,
  Param,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  HttpCode,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension, ApiParam, ApiResponse } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { ErrorResponseDto } from '../../common/response.dto';
import { BizException } from '../../common/errors/biz.exception';
import {
  ScopeRoleInputDto,
  ScopeRolePatchDto,
  ScopeRoleDto,
  RegionInputDto,
  RegionPatchDto,
  RegionDto,
  TabConfigInputDto,
  TabConfigPatchDto,
  TabConfigDto,
  SeasonPhaseInputDto,
  SeasonPhasePatchDto,
  SeasonPhaseDto,
  PolicyKeyDto,
  PolicySettingDto,
  PolicyAuditDto,
  PolicySettingAdminInputDto,
  FeatureFlagDto,
  FeatureFlagInputDto,
} from '../../domain/ecosystem/identity.dto';
import { PlanOkDto, PlanListQueryDto } from '../../domain/ecosystem/shared.dto';

@ApiTags('Plan · foundation · admin')
@AdminAudience()
@TransactionalAudit()
@Controller('/api/admin/v1')
export class PlanFoundationAdminController {
  constructor(
    private readonly features: EcosystemFeatures,
    private readonly identity: EcosystemIdentity,
    private readonly idem: Idempotency,
    private readonly management: IdentityAdministration,
  ) {}
  @Get('features')
  @ApiOperation({
    operationId: 'PlanFoundationAdminController_getFeatures',
    summary: 'GET /api/admin/v1/features',
    description: 'Implemented with current authorization, optimistic versions and audit.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_foundation:read')
  @ApiDataResponse(FeatureFlagDto, { array: true })
  async getFeatures() {
    return this.features.list();
  }

  @Get('policy-audits')
  @ApiOperation({
    operationId: 'PlanFoundationAdminController_getPolicyAudits',
    summary: 'DRAFT · GET /api/admin/v1/policy-audits',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_foundation:read')
  @ApiDataResponse(PolicyAuditDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getPolicyAudits(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'foundation',
      operationId: 'PlanFoundationAdminController_getPolicyAudits',
    });
  }

  @Get('policy-keys')
  @ApiOperation({
    operationId: 'PlanFoundationAdminController_getPolicyKeys',
    summary: 'DRAFT · GET /api/admin/v1/policy-keys',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_foundation:read')
  @ApiDataResponse(PolicyKeyDto, { array: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getPolicyKeys() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'foundation',
      operationId: 'PlanFoundationAdminController_getPolicyKeys',
    });
  }

  @Get('policy-settings')
  @ApiOperation({
    operationId: 'PlanFoundationAdminController_getPolicySettings',
    summary: 'DRAFT · GET /api/admin/v1/policy-settings',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_foundation:read')
  @ApiDataResponse(PolicySettingDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getPolicySettings(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'foundation',
      operationId: 'PlanFoundationAdminController_getPolicySettings',
    });
  }

  @Put('policy-settings')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanFoundationAdminController_putPolicySettings',
    summary: 'DRAFT · PUT /api/admin/v1/policy-settings',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_foundation:write')
  @ApiDataResponse(PolicySettingDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  putPolicySettings(@Body() _input: PolicySettingAdminInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'foundation',
      operationId: 'PlanFoundationAdminController_putPolicySettings',
    });
  }

  @Get('regions')
  @ApiOperation({
    operationId: 'PlanFoundationAdminController_getRegions',
    summary: 'GET /api/admin/v1/regions',
    description: 'Implemented with current authorization, optimistic versions and audit.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_foundation:read')
  @ApiDataResponse(RegionDto, { page: true })
  async getRegions(@Query() query: PlanListQueryDto) {
    return this.management.regions(query);
  }

  @Post('regions')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanFoundationAdminController_postRegions',
    summary: 'POST /api/admin/v1/regions',
    description: 'Implemented with current authorization, optimistic versions and audit.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_foundation:write')
  @HttpCode(200)
  @ApiDataResponse(RegionDto)
  async postRegions(@Body() input: RegionInputDto, @Req() req: HttpRequest) {
    return planWrite(this.idem, req, () => this.management.saveRegion(input, auditActor(req)));
  }

  @Get('scope-roles')
  @ApiOperation({
    operationId: 'PlanFoundationAdminController_getScopeRoles',
    summary: 'GET /api/admin/v1/scope-roles',
    description: 'Implemented with current authorization, optimistic versions and audit.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_foundation:read')
  @ApiDataResponse(ScopeRoleDto, { page: true })
  async getScopeRoles(@Query() query: PlanListQueryDto) {
    return this.identity.roles(query);
  }

  @Post('scope-roles')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanFoundationAdminController_postScopeRoles',
    summary: 'POST /api/admin/v1/scope-roles',
    description: 'Implemented with current authorization, optimistic versions and audit.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_foundation:write')
  @HttpCode(200)
  @ApiDataResponse(ScopeRoleDto)
  async postScopeRoles(@Body() input: ScopeRoleInputDto, @Req() req: HttpRequest) {
    return planWrite(this.idem, req, () => this.identity.saveRole(input, auditActor(req)));
  }

  @Get('season-phases')
  @ApiOperation({
    operationId: 'PlanFoundationAdminController_getSeasonPhases',
    summary: 'GET /api/admin/v1/season-phases',
    description: 'Implemented with current authorization, optimistic versions and audit.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_foundation:read')
  @ApiDataResponse(SeasonPhaseDto, { page: true })
  async getSeasonPhases(@Query() query: PlanListQueryDto) {
    return this.management.phases(query);
  }

  @Post('season-phases')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanFoundationAdminController_postSeasonPhases',
    summary: 'POST /api/admin/v1/season-phases',
    description: 'Implemented with current authorization, optimistic versions and audit.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_foundation:write')
  @HttpCode(200)
  @ApiDataResponse(SeasonPhaseDto)
  async postSeasonPhases(@Body() input: SeasonPhaseInputDto, @Req() req: HttpRequest) {
    return planWrite(this.idem, req, () => this.management.savePhase(input, auditActor(req)));
  }

  @Get('tab-configs')
  @ApiOperation({
    operationId: 'PlanFoundationAdminController_getTabConfigs',
    summary: 'GET /api/admin/v1/tab-configs',
    description: 'Implemented with current authorization, optimistic versions and audit.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_foundation:read')
  @ApiDataResponse(TabConfigDto, { page: true })
  async getTabConfigs(@Query() query: PlanListQueryDto) {
    return this.management.tabs(query);
  }

  @Post('tab-configs')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanFoundationAdminController_postTabConfigs',
    summary: 'POST /api/admin/v1/tab-configs',
    description: 'Implemented with current authorization, optimistic versions and audit.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_foundation:write')
  @HttpCode(200)
  @ApiDataResponse(TabConfigDto)
  async postTabConfigs(@Body() input: TabConfigInputDto, @Req() req: HttpRequest) {
    return planWrite(this.idem, req, () => this.management.saveTab(input, auditActor(req)));
  }

  @Put('features/:key')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanFoundationAdminController_putFeaturesKey',
    summary: 'PUT /api/admin/v1/features/{key}',
    description: 'Implemented with current authorization, optimistic versions and audit.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_foundation:write')
  @ApiParam({ name: 'key', type: String })
  @ApiDataResponse(FeatureFlagDto)
  async putFeaturesKey(
    @Param('key') key: string,
    @Body() input: FeatureFlagInputDto,
    @Req() req: HttpRequest,
  ) {
    return planWrite(this.idem, req, () => this.features.save(key, input, auditActor(req)));
  }

  @Get('regions/:code')
  @ApiOperation({
    operationId: 'PlanFoundationAdminController_getRegionsId',
    summary: 'GET /api/admin/v1/regions/{code}',
    description: 'Implemented with current authorization, optimistic versions and audit.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_foundation:read')
  @ApiParam({ name: 'code', type: String })
  @ApiDataResponse(RegionDto)
  async getRegionsId(@Param('code') code: string) {
    return this.management.region(code);
  }

  @Patch('regions/:code')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanFoundationAdminController_patchRegionsId',
    summary: 'PATCH /api/admin/v1/regions/{code}',
    description: 'Implemented with current authorization, optimistic versions and audit.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_foundation:write')
  @ApiParam({ name: 'code', type: String })
  @ApiDataResponse(RegionDto)
  async patchRegionsId(
    @Param('code') code: string,
    @Body() input: RegionPatchDto,
    @Req() req: HttpRequest,
  ) {
    return planWrite(this.idem, req, () =>
      this.management.saveRegion(input, auditActor(req), code),
    );
  }

  @Delete('scope-roles/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanFoundationAdminController_deleteScopeRolesId',
    summary: 'DELETE /api/admin/v1/scope-roles/{id}',
    description: 'Implemented with current authorization, optimistic versions and audit.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_foundation:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PlanOkDto)
  async deleteScopeRolesId(@Param('id') id: string, @Req() req: HttpRequest) {
    return planWrite(this.idem, req, () => this.identity.revokeRole(id, auditActor(req)));
  }

  @Get('scope-roles/:id')
  @ApiOperation({
    operationId: 'PlanFoundationAdminController_getScopeRolesId',
    summary: 'GET /api/admin/v1/scope-roles/{id}',
    description: 'Implemented with current authorization, optimistic versions and audit.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_foundation:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ScopeRoleDto)
  async getScopeRolesId(@Param('id') id: string) {
    return this.identity.role(id);
  }

  @Patch('scope-roles/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanFoundationAdminController_patchScopeRolesId',
    summary: 'PATCH /api/admin/v1/scope-roles/{id}',
    description: 'Implemented with current authorization, optimistic versions and audit.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_foundation:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ScopeRoleDto)
  async patchScopeRolesId(
    @Param('id') id: string,
    @Body() input: ScopeRolePatchDto,
    @Req() req: HttpRequest,
  ) {
    return planWrite(this.idem, req, () => this.identity.saveRole(input, auditActor(req), id));
  }

  @Get('season-phases/:id')
  @ApiOperation({
    operationId: 'PlanFoundationAdminController_getSeasonPhasesId',
    summary: 'GET /api/admin/v1/season-phases/{id}',
    description: 'Implemented with current authorization, optimistic versions and audit.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_foundation:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(SeasonPhaseDto)
  async getSeasonPhasesId(@Param('id') id: string) {
    return this.management.phase(id);
  }

  @Patch('season-phases/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanFoundationAdminController_patchSeasonPhasesId',
    summary: 'PATCH /api/admin/v1/season-phases/{id}',
    description: 'Implemented with current authorization, optimistic versions and audit.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_foundation:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(SeasonPhaseDto)
  async patchSeasonPhasesId(
    @Param('id') id: string,
    @Body() input: SeasonPhasePatchDto,
    @Req() req: HttpRequest,
  ) {
    return planWrite(this.idem, req, () => this.management.savePhase(input, auditActor(req), id));
  }

  @Get('tab-configs/:id')
  @ApiOperation({
    operationId: 'PlanFoundationAdminController_getTabConfigsId',
    summary: 'GET /api/admin/v1/tab-configs/{id}',
    description: 'Implemented with current authorization, optimistic versions and audit.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_foundation:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(TabConfigDto)
  async getTabConfigsId(@Param('id') id: string) {
    return this.management.tab(id);
  }

  @Patch('tab-configs/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanFoundationAdminController_patchTabConfigsId',
    summary: 'PATCH /api/admin/v1/tab-configs/{id}',
    description: 'Implemented with current authorization, optimistic versions and audit.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_foundation:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(TabConfigDto)
  async patchTabConfigsId(
    @Param('id') id: string,
    @Body() input: TabConfigPatchDto,
    @Req() req: HttpRequest,
  ) {
    return planWrite(this.idem, req, () => this.management.saveTab(input, auditActor(req), id));
  }

  @Get('scope-tree')
  @ApiOperation({
    operationId: 'PlanFoundationAdminController_getScopeTree',
    summary: '范围树与管理员空位',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_foundation:read')
  @ApiDataResponse(ScopeTreeNodeDto, { array: true })
  getScopeTree() {
    return this.management.scopeTree();
  }

  @Get('scope-assignees')
  @ApiOperation({
    operationId: 'PlanFoundationAdminController_getScopeAssignees',
    summary: '指派候选用户（仅昵称和账号 ID）',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_foundation:read')
  @ApiDataResponse(ScopeAssigneeDto, { page: true })
  getScopeAssignees(@Query() query: PlanListQueryDto) {
    return this.management.assignees(query);
  }
}
