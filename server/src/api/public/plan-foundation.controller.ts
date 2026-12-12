import { Env } from '../../config/env';
import { communityWrites, intakeSnapshot } from '../../config/intake';
import { IntakeDto } from '../../config/intake.dto';
import { Settings } from '../../domain/site/settings';
import { auditActor } from '../../common/audit';
import { EcosystemPolicies } from '../../domain/ecosystem/policies';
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
  Header,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension, ApiParam } from '@nestjs/swagger';
import { Public } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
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
  PublicRegionDto,
  PublicRegionQueryDto,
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
    private readonly settings: Settings,
    private readonly features: EcosystemFeatures,
    private readonly env: Env,
    private readonly identity: EcosystemIdentity,
    private readonly idem: Idempotency,
    private readonly policies: EcosystemPolicies,
  ) {}
  @Get('intake')
  @Public()
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    operationId: 'PlanFoundationPublicController_getIntake',
    summary: 'Current account intake capabilities',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(IntakeDto)
  getIntake(@Req() req: HttpRequest) {
    return intakeSnapshot(this.env, req.principal?.id);
  }

  @Get('features')
  @ApiOperation({
    operationId: 'PlanFoundationPublicController_getFeatures',
    summary: 'GET /api/v1/features',
    description: 'Implemented with current authorization, optimistic versions and audit.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Public()
  @ApiDataResponse(FeatureFlagDto, { array: true })
  async getFeatures(@Req() req: HttpRequest) {
    const features = await this.features.list();
    return features.map((row) =>
      row.key === 'community'
        ? { ...row, writeEnabled: row.available && communityWrites(this.env, req.principal?.id) }
        : row,
    );
  }

  @Get('regions')
  @Public()
  @ApiOperation({
    operationId: 'PlanFoundationPublicController_getRegions',
    summary: 'GET /api/v1/regions',
    description:
      'Enabled province-level regions directly under enabled CN, ordered by code. Excludes the country root and districts; names are configured single-language text, lang is accepted and ignored.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PublicRegionDto, { array: true })
  async getRegions(@Query() _query: PublicRegionQueryDto) {
    return this.identity.publicRegions();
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
    return this.identity.myScopes(req.principal!, await this.settings.language(req));
  }

  @Get('policies/resolve')
  @ApiOperation({
    operationId: 'PlanFoundationPublicController_getPoliciesResolve',
    summary: 'GET /api/v1/policies/resolve',
    description:
      'Policies use verified scopes, age defaults, strict merging, ancestor locks and audit.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ResolvedPolicyDto, { array: true })
  async getPoliciesResolve(@Query() query: PolicyResolveQueryDto, @Req() req: HttpRequest) {
    return this.policies.resolve(req.principal!, query);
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
    summary: 'GET /api/v1/me/policies/{key}',
    description:
      'Policies use verified scopes, age defaults, strict merging, ancestor locks and audit.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'key', type: String })
  @ApiDataResponse(PolicySettingDto)
  async getMePoliciesKey(@Param('key') key: string, @Req() req: HttpRequest) {
    return this.policies.read(req.principal!, 'USER', req.principal!.id, key);
  }

  @Put('me/policies/:key')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanFoundationPublicController_putMePoliciesKey',
    summary: 'PUT /api/v1/me/policies/{key}',
    description:
      'Policies use verified scopes, age defaults, strict merging, ancestor locks and audit.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'key', type: String })
  @ApiDataResponse(PolicySettingDto)
  async putMePoliciesKey(
    @Param('key') key: string,
    @Body() input: PolicySettingInputDto,
    @Req() req: HttpRequest,
  ) {
    return planWrite(this.idem, req, () =>
      this.policies.save(req.principal!, 'USER', req.principal!.id, key, input, auditActor(req)),
    );
  }

  @Get('me/children/:userId/policies/:key')
  @ApiOperation({
    operationId: 'PlanFoundationPublicController_getMeChildrenUseridPoliciesKey',
    summary: 'GET /api/v1/me/children/{userId}/policies/{key}',
    description:
      'Policies use verified scopes, age defaults, strict merging, ancestor locks and audit.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'userId', type: String })
  @ApiParam({ name: 'key', type: String })
  @ApiDataResponse(PolicySettingDto)
  async getMeChildrenUseridPoliciesKey(
    @Param('userId') userId: string,
    @Param('key') key: string,
    @Req() req: HttpRequest,
  ) {
    return this.policies.read(req.principal!, 'PARENT', userId, key);
  }

  @Put('me/children/:userId/policies/:key')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanFoundationPublicController_putMeChildrenUseridPoliciesKey',
    summary: 'PUT /api/v1/me/children/{userId}/policies/{key}',
    description:
      'Policies use verified scopes, age defaults, strict merging, ancestor locks and audit.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'userId', type: String })
  @ApiParam({ name: 'key', type: String })
  @ApiDataResponse(PolicySettingDto)
  async putMeChildrenUseridPoliciesKey(
    @Param('userId') userId: string,
    @Param('key') key: string,
    @Body() input: PolicySettingInputDto,
    @Req() req: HttpRequest,
  ) {
    return planWrite(this.idem, req, () =>
      this.policies.save(req.principal!, 'PARENT', userId, key, input, auditActor(req)),
    );
  }

  @Get('scopes/:scopeType/:scopeId/policies/:key')
  @ApiOperation({
    operationId: 'PlanFoundationPublicController_getScopesScopetypeScopeidPoliciesKey',
    summary: 'GET /api/v1/scopes/{scopeType}/{scopeId}/policies/{key}',
    description:
      'Policies use verified scopes, age defaults, strict merging, ancestor locks and audit.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'scopeType', type: String })
  @ApiParam({ name: 'scopeId', type: String })
  @ApiParam({ name: 'key', type: String })
  @ApiDataResponse(PolicySettingDto)
  async getScopesScopetypeScopeidPoliciesKey(
    @Param('scopeType') scopeType: string,
    @Param('scopeId') scopeId: string,
    @Param('key') key: string,
    @Req() req: HttpRequest,
  ) {
    return this.policies.read(req.principal!, scopeType, scopeId, key);
  }

  @Put('scopes/:scopeType/:scopeId/policies/:key')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanFoundationPublicController_putScopesScopetypeScopeidPoliciesKey',
    summary: 'PUT /api/v1/scopes/{scopeType}/{scopeId}/policies/{key}',
    description:
      'Policies use verified scopes, age defaults, strict merging, ancestor locks and audit.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'scopeType', type: String })
  @ApiParam({ name: 'scopeId', type: String })
  @ApiParam({ name: 'key', type: String })
  @ApiDataResponse(PolicySettingDto)
  async putScopesScopetypeScopeidPoliciesKey(
    @Param('scopeType') scopeType: string,
    @Param('scopeId') scopeId: string,
    @Param('key') key: string,
    @Body() input: PolicySettingInputDto,
    @Req() req: HttpRequest,
  ) {
    return planWrite(this.idem, req, () =>
      this.policies.save(req.principal!, scopeType, scopeId, key, input, auditActor(req)),
    );
  }
}
