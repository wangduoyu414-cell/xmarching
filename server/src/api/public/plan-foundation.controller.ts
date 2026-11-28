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
import { Public } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { ErrorResponseDto } from '../../common/response.dto';
import { BizException } from '../../common/errors/biz.exception';
import {
  PersonaInputDto,
  PersonaPatchDto,
  PersonaDto,
  ScopeRoleDto,
  TabConfigDto,
  PolicySettingInputDto,
  PolicySettingDto,
  FeatureFlagDto,
  IdentitySnapshotDto,
} from '../../domain/ecosystem/identity.dto';
import {
  PlanOkDto,
  PolicyResolveQueryDto,
  ResolvedPolicyDto,
} from '../../domain/ecosystem/shared.dto';

@ApiTags('Plan · foundation · public')
@Controller('/api/v1')
export class PlanFoundationPublicController {
  constructor(
    private readonly features: EcosystemFeatures,
    private readonly identity: EcosystemIdentity,
    private readonly idem: Idempotency,
  ) {}
  @Get('features')
  @ApiOperation({
    operationId: 'PlanFoundationPublicController_getFeatures',
    summary: 'GET /api/v1/features',
    description: 'Implemented with current authorization, optimistic versions and audit.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Public()
  @ApiDataResponse(FeatureFlagDto, { array: true })
  async getFeatures() {
    return this.features.list();
  }

  @Get('tab-config')
  @ApiOperation({
    operationId: 'PlanFoundationPublicController_getTabConfig',
    summary: 'GET /api/v1/tab-config',
    description: 'Implemented with current authorization, optimistic versions and audit.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(TabConfigDto)
  async getTabConfig(@Req() req: HttpRequest) {
    return this.identity.tabs(req.principal!);
  }

  @Get('me/identity-snapshot')
  @ApiOperation({
    operationId: 'PlanFoundationPublicController_getMeIdentitySnapshot',
    summary: 'GET /api/v1/me/identity-snapshot',
    description: 'Implemented with current authorization, optimistic versions and audit.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(IdentitySnapshotDto)
  async getMeIdentitySnapshot(@Req() req: HttpRequest) {
    await this.features.require('identity');
    return this.identity.snapshot(req.principal!);
  }

  @Get('me/personas')
  @ApiOperation({
    operationId: 'PlanFoundationPublicController_getMePersonas',
    summary: 'GET /api/v1/me/personas',
    description: 'Implemented with current authorization, optimistic versions and audit.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PersonaDto, { array: true })
  async getMePersonas(@Req() req: HttpRequest) {
    return this.identity.personas(req.principal!);
  }

  @Post('me/personas')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanFoundationPublicController_postMePersonas',
    summary: 'POST /api/v1/me/personas',
    description: 'Implemented with current authorization, optimistic versions and audit.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @HttpCode(200)
  @ApiDataResponse(PersonaDto)
  async postMePersonas(@Body() input: PersonaInputDto, @Req() req: HttpRequest) {
    return planWrite(this.idem, req, () => this.identity.savePersona(req.principal!, input));
  }

  @Get('me/scopes')
  @ApiOperation({
    operationId: 'PlanFoundationPublicController_getMeScopes',
    summary: 'GET /api/v1/me/scopes',
    description: 'Implemented with current authorization, optimistic versions and audit.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ScopeRoleDto, { array: true })
  async getMeScopes(@Req() req: HttpRequest) {
    return this.identity.myScopes(req.principal!);
  }

  @Get('policies/resolve')
  @ApiOperation({
    operationId: 'PlanFoundationPublicController_getPoliciesResolve',
    summary: 'DRAFT · GET /api/v1/policies/resolve',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiDataResponse(ResolvedPolicyDto, { array: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getPoliciesResolve(@Query() _query: PolicyResolveQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'foundation',
      operationId: 'PlanFoundationPublicController_getPoliciesResolve',
    });
  }

  @Delete('me/personas/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanFoundationPublicController_deleteMePersonasId',
    summary: 'DELETE /api/v1/me/personas/{id}',
    description: 'Implemented with current authorization, optimistic versions and audit.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PlanOkDto)
  async deleteMePersonasId(@Param('id') id: string, @Req() req: HttpRequest) {
    return planWrite(this.idem, req, () => this.identity.removePersona(req.principal!, id));
  }

  @Patch('me/personas/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanFoundationPublicController_patchMePersonasId',
    summary: 'PATCH /api/v1/me/personas/{id}',
    description: 'Implemented with current authorization, optimistic versions and audit.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PersonaDto)
  async patchMePersonasId(
    @Param('id') id: string,
    @Body() input: PersonaPatchDto,
    @Req() req: HttpRequest,
  ) {
    return planWrite(this.idem, req, () => this.identity.savePersona(req.principal!, input, id));
  }

  @Get('me/policies/:key')
  @ApiOperation({
    operationId: 'PlanFoundationPublicController_getMePoliciesKey',
    summary: 'DRAFT · GET /api/v1/me/policies/{key}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'key', type: String })
  @ApiDataResponse(PolicySettingDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getMePoliciesKey() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'foundation',
      operationId: 'PlanFoundationPublicController_getMePoliciesKey',
    });
  }

  @Put('me/policies/:key')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanFoundationPublicController_putMePoliciesKey',
    summary: 'DRAFT · PUT /api/v1/me/policies/{key}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'key', type: String })
  @ApiDataResponse(PolicySettingDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  putMePoliciesKey(@Body() _input: PolicySettingInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'foundation',
      operationId: 'PlanFoundationPublicController_putMePoliciesKey',
    });
  }

  @Get('me/children/:userId/policies/:key')
  @ApiOperation({
    operationId: 'PlanFoundationPublicController_getMeChildrenUseridPoliciesKey',
    summary: 'DRAFT · GET /api/v1/me/children/{userId}/policies/{key}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'userId', type: String })
  @ApiParam({ name: 'key', type: String })
  @ApiDataResponse(PolicySettingDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getMeChildrenUseridPoliciesKey() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'foundation',
      operationId: 'PlanFoundationPublicController_getMeChildrenUseridPoliciesKey',
    });
  }

  @Put('me/children/:userId/policies/:key')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanFoundationPublicController_putMeChildrenUseridPoliciesKey',
    summary: 'DRAFT · PUT /api/v1/me/children/{userId}/policies/{key}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'userId', type: String })
  @ApiParam({ name: 'key', type: String })
  @ApiDataResponse(PolicySettingDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  putMeChildrenUseridPoliciesKey(@Body() _input: PolicySettingInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'foundation',
      operationId: 'PlanFoundationPublicController_putMeChildrenUseridPoliciesKey',
    });
  }

  @Get('scopes/:scopeType/:scopeId/policies/:key')
  @ApiOperation({
    operationId: 'PlanFoundationPublicController_getScopesScopetypeScopeidPoliciesKey',
    summary: 'DRAFT · GET /api/v1/scopes/{scopeType}/{scopeId}/policies/{key}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'scopeType', type: String })
  @ApiParam({ name: 'scopeId', type: String })
  @ApiParam({ name: 'key', type: String })
  @ApiDataResponse(PolicySettingDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getScopesScopetypeScopeidPoliciesKey() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'foundation',
      operationId: 'PlanFoundationPublicController_getScopesScopetypeScopeidPoliciesKey',
    });
  }

  @Put('scopes/:scopeType/:scopeId/policies/:key')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanFoundationPublicController_putScopesScopetypeScopeidPoliciesKey',
    summary: 'DRAFT · PUT /api/v1/scopes/{scopeType}/{scopeId}/policies/{key}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'scopeType', type: String })
  @ApiParam({ name: 'scopeId', type: String })
  @ApiParam({ name: 'key', type: String })
  @ApiDataResponse(PolicySettingDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  putScopesScopetypeScopeidPoliciesKey(@Body() _input: PolicySettingInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'foundation',
      operationId: 'PlanFoundationPublicController_putScopesScopetypeScopeidPoliciesKey',
    });
  }
}
