import { PlanMutation } from '../../common/plan-mutation';
import { Controller, Body, Query, Get, Post, Put, Patch, Delete, HttpCode } from '@nestjs/common';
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
  @Get('features')
  @ApiOperation({
    operationId: 'PlanFoundationPublicController_getFeatures',
    summary: 'DRAFT · GET /api/v1/features',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @Public()
  @ApiDataResponse(FeatureFlagDto, { array: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getFeatures() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'foundation',
      operationId: 'PlanFoundationPublicController_getFeatures',
    });
  }

  @Get('tab-config')
  @ApiOperation({
    operationId: 'PlanFoundationPublicController_getTabConfig',
    summary: 'DRAFT · GET /api/v1/tab-config',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiDataResponse(TabConfigDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getTabConfig() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'foundation',
      operationId: 'PlanFoundationPublicController_getTabConfig',
    });
  }

  @Get('me/identity-snapshot')
  @ApiOperation({
    operationId: 'PlanFoundationPublicController_getMeIdentitySnapshot',
    summary: 'DRAFT · GET /api/v1/me/identity-snapshot',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiDataResponse(IdentitySnapshotDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getMeIdentitySnapshot() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'foundation',
      operationId: 'PlanFoundationPublicController_getMeIdentitySnapshot',
    });
  }

  @Get('me/personas')
  @ApiOperation({
    operationId: 'PlanFoundationPublicController_getMePersonas',
    summary: 'DRAFT · GET /api/v1/me/personas',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiDataResponse(PersonaDto, { array: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getMePersonas() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'foundation',
      operationId: 'PlanFoundationPublicController_getMePersonas',
    });
  }

  @Post('me/personas')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanFoundationPublicController_postMePersonas',
    summary: 'DRAFT · POST /api/v1/me/personas',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiDataResponse(PersonaDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postMePersonas(@Body() _input: PersonaInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'foundation',
      operationId: 'PlanFoundationPublicController_postMePersonas',
    });
  }

  @Get('me/scopes')
  @ApiOperation({
    operationId: 'PlanFoundationPublicController_getMeScopes',
    summary: 'DRAFT · GET /api/v1/me/scopes',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiDataResponse(ScopeRoleDto, { array: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getMeScopes() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'foundation',
      operationId: 'PlanFoundationPublicController_getMeScopes',
    });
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
    summary: 'DRAFT · DELETE /api/v1/me/personas/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PlanOkDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  deleteMePersonasId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'foundation',
      operationId: 'PlanFoundationPublicController_deleteMePersonasId',
    });
  }

  @Patch('me/personas/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanFoundationPublicController_patchMePersonasId',
    summary: 'DRAFT · PATCH /api/v1/me/personas/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PersonaDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchMePersonasId(@Body() _input: PersonaPatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'foundation',
      operationId: 'PlanFoundationPublicController_patchMePersonasId',
    });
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
