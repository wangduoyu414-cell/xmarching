import { PlanMutation } from '../../common/plan-mutation';
import { Controller, Body, Query, Get, Post, Patch, Delete, HttpCode } from '@nestjs/common';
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
    summary: 'DRAFT · GET /api/admin/v1/community-terms',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_community:read')
  @ApiDataResponse(CommunityTermDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getCommunityTerms(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'community',
      operationId: 'PlanCommunityAdminController_getCommunityTerms',
    });
  }

  @Post('community-terms')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanCommunityAdminController_postCommunityTerms',
    summary: 'DRAFT · POST /api/admin/v1/community-terms',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_community:write')
  @HttpCode(200)
  @ApiDataResponse(CommunityTermDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postCommunityTerms(@Body() _input: CommunityTermInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'community',
      operationId: 'PlanCommunityAdminController_postCommunityTerms',
    });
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
    summary: 'DRAFT · DELETE /api/admin/v1/community-terms/{id}',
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
  deleteCommunityTermsId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'community',
      operationId: 'PlanCommunityAdminController_deleteCommunityTermsId',
    });
  }

  @Get('community-terms/:id')
  @ApiOperation({
    operationId: 'PlanCommunityAdminController_getCommunityTermsId',
    summary: 'DRAFT · GET /api/admin/v1/community-terms/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_community:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(CommunityTermDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getCommunityTermsId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'community',
      operationId: 'PlanCommunityAdminController_getCommunityTermsId',
    });
  }

  @Patch('community-terms/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanCommunityAdminController_patchCommunityTermsId',
    summary: 'DRAFT · PATCH /api/admin/v1/community-terms/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_community:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(CommunityTermDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchCommunityTermsId(@Body() _input: CommunityTermPatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'community',
      operationId: 'PlanCommunityAdminController_patchCommunityTermsId',
    });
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
