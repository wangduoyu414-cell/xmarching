import { HttpRequest } from '../../common/http';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { Idempotency } from '../../common/redis-tools';
import { planWrite } from '../../common/plan-mutation';
import { CommunityTerms } from '../../domain/ecosystem/community-terms';
import { PlanMutation } from '../../common/plan-mutation';
import {
  Controller,
  Body,
  Query,
  Get,
  Post,
  Patch,
  Delete,
  HttpCode,
  Req,
  Param,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension, ApiParam, ApiResponse } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { ErrorResponseDto } from '../../common/response.dto';
import { BizException } from '../../common/errors/biz.exception';
import {
  SpaceInputDto,
  SpacePatchDto,
  SpaceDto,
  CommunityTermInputDto,
  CommunityTermPatchDto,
  CommunityTermDto,
  ClinicSessionInputDto,
  ClinicSessionPatchDto,
  ClinicSessionDto,
} from '../../domain/ecosystem/community.dto';
import { PlanOkDto, PlanListQueryDto } from '../../domain/ecosystem/shared.dto';

@ApiTags('Plan · community · admin')
@AdminAudience()
@Controller('/api/admin/v1')
export class PlanCommunityAdminController {
  constructor(
    private readonly terms: CommunityTerms,
    private readonly idem: Idempotency,
  ) {}
  @Get('clinic-sessions')
  @ApiOperation({
    operationId: 'PlanCommunityAdminController_getClinicSessions',
    summary: 'DRAFT · GET /api/admin/v1/clinic-sessions',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_community:read')
  @ApiDataResponse(ClinicSessionDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getClinicSessions(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'community',
      operationId: 'PlanCommunityAdminController_getClinicSessions',
    });
  }

  @Post('clinic-sessions')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanCommunityAdminController_postClinicSessions',
    summary: 'DRAFT · POST /api/admin/v1/clinic-sessions',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_community:write')
  @HttpCode(200)
  @ApiDataResponse(ClinicSessionDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postClinicSessions(@Body() _input: ClinicSessionInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'community',
      operationId: 'PlanCommunityAdminController_postClinicSessions',
    });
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

  @Get('spaces')
  @ApiOperation({
    operationId: 'PlanCommunityAdminController_getSpaces',
    summary: 'DRAFT · GET /api/admin/v1/spaces',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_community:read')
  @ApiDataResponse(SpaceDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getSpaces(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'community',
      operationId: 'PlanCommunityAdminController_getSpaces',
    });
  }

  @Post('spaces')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanCommunityAdminController_postSpaces',
    summary: 'DRAFT · POST /api/admin/v1/spaces',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_community:write')
  @HttpCode(200)
  @ApiDataResponse(SpaceDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postSpaces(@Body() _input: SpaceInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'community',
      operationId: 'PlanCommunityAdminController_postSpaces',
    });
  }

  @Delete('clinic-sessions/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanCommunityAdminController_deleteClinicSessionsId',
    summary: 'DRAFT · DELETE /api/admin/v1/clinic-sessions/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_community:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PlanOkDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  deleteClinicSessionsId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'community',
      operationId: 'PlanCommunityAdminController_deleteClinicSessionsId',
    });
  }

  @Get('clinic-sessions/:id')
  @ApiOperation({
    operationId: 'PlanCommunityAdminController_getClinicSessionsId',
    summary: 'DRAFT · GET /api/admin/v1/clinic-sessions/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_community:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ClinicSessionDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getClinicSessionsId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'community',
      operationId: 'PlanCommunityAdminController_getClinicSessionsId',
    });
  }

  @Patch('clinic-sessions/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanCommunityAdminController_patchClinicSessionsId',
    summary: 'DRAFT · PATCH /api/admin/v1/clinic-sessions/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_community:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ClinicSessionDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchClinicSessionsId(@Body() _input: ClinicSessionPatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'community',
      operationId: 'PlanCommunityAdminController_patchClinicSessionsId',
    });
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

  @Get('spaces/:id')
  @ApiOperation({
    operationId: 'PlanCommunityAdminController_getSpacesId',
    summary: 'DRAFT · GET /api/admin/v1/spaces/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_community:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(SpaceDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getSpacesId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'community',
      operationId: 'PlanCommunityAdminController_getSpacesId',
    });
  }

  @Patch('spaces/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanCommunityAdminController_patchSpacesId',
    summary: 'DRAFT · PATCH /api/admin/v1/spaces/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_community:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(SpaceDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchSpacesId(@Body() _input: SpacePatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'community',
      operationId: 'PlanCommunityAdminController_patchSpacesId',
    });
  }
}
