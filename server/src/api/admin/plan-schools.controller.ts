import { PlanMutation } from '../../common/plan-mutation';
import { Controller, Body, Query, Get, Post, Patch, HttpCode } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension, ApiParam, ApiResponse } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { ErrorResponseDto } from '../../common/response.dto';
import { BizException } from '../../common/errors/biz.exception';
import {
  SchoolInputDto,
  SchoolPatchDto,
  SchoolDto,
  SchoolRequestDto,
  SchoolMergeInputDto,
} from '../../domain/ecosystem/schools.dto';
import { PlanDecisionDto, PlanListQueryDto } from '../../domain/ecosystem/shared.dto';

@ApiTags('Plan · schools · admin')
@AdminAudience()
@Controller('/api/admin/v1')
export class PlanSchoolsAdminController {
  @Get('school-requests')
  @ApiOperation({
    operationId: 'PlanSchoolsAdminController_getSchoolRequests',
    summary: 'DRAFT · GET /api/admin/v1/school-requests',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_schools:read')
  @ApiDataResponse(SchoolRequestDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getSchoolRequests(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'schools',
      operationId: 'PlanSchoolsAdminController_getSchoolRequests',
    });
  }

  @Get('schools')
  @ApiOperation({
    operationId: 'PlanSchoolsAdminController_getSchools',
    summary: 'DRAFT · GET /api/admin/v1/schools',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_schools:read')
  @ApiDataResponse(SchoolDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getSchools(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'schools',
      operationId: 'PlanSchoolsAdminController_getSchools',
    });
  }

  @Post('schools')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanSchoolsAdminController_postSchools',
    summary: 'DRAFT · POST /api/admin/v1/schools',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_schools:write')
  @HttpCode(200)
  @ApiDataResponse(SchoolDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postSchools(@Body() _input: SchoolInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'schools',
      operationId: 'PlanSchoolsAdminController_postSchools',
    });
  }

  @Post('schools/merge')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanSchoolsAdminController_postSchoolsMerge',
    summary: 'DRAFT · POST /api/admin/v1/schools/merge',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_schools:write')
  @HttpCode(200)
  @ApiDataResponse(SchoolDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postSchoolsMerge(@Body() _input: SchoolMergeInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'schools',
      operationId: 'PlanSchoolsAdminController_postSchoolsMerge',
    });
  }

  @Get('school-requests/:id')
  @ApiOperation({
    operationId: 'PlanSchoolsAdminController_getSchoolRequestsId',
    summary: 'DRAFT · GET /api/admin/v1/school-requests/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_schools:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(SchoolRequestDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getSchoolRequestsId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'schools',
      operationId: 'PlanSchoolsAdminController_getSchoolRequestsId',
    });
  }

  @Get('schools/:id')
  @ApiOperation({
    operationId: 'PlanSchoolsAdminController_getSchoolsId',
    summary: 'DRAFT · GET /api/admin/v1/schools/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_schools:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(SchoolDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getSchoolsId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'schools',
      operationId: 'PlanSchoolsAdminController_getSchoolsId',
    });
  }

  @Patch('schools/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanSchoolsAdminController_patchSchoolsId',
    summary: 'DRAFT · PATCH /api/admin/v1/schools/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_schools:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(SchoolDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchSchoolsId(@Body() _input: SchoolPatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'schools',
      operationId: 'PlanSchoolsAdminController_patchSchoolsId',
    });
  }

  @Post('school-requests/:id/review')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanSchoolsAdminController_postSchoolRequestsIdReview',
    summary: 'DRAFT · POST /api/admin/v1/school-requests/{id}/review',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_schools:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(SchoolRequestDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postSchoolRequestsIdReview(@Body() _input: PlanDecisionDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'schools',
      operationId: 'PlanSchoolsAdminController_postSchoolRequestsIdReview',
    });
  }
}
