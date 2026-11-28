import { PlanMutation } from '../../common/plan-mutation';
import { Controller, Body, Query, Get, Post, Patch, Delete, HttpCode } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension, ApiParam, ApiResponse } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { ErrorResponseDto } from '../../common/response.dto';
import { BizException } from '../../common/errors/biz.exception';
import {
  GearModelInputDto,
  GearModelPatchDto,
  GearModelDto,
} from '../../domain/ecosystem/gear.dto';
import { PlanOkDto, PlanVersionDto, PlanListQueryDto } from '../../domain/ecosystem/shared.dto';

@ApiTags('Plan · gear · admin')
@AdminAudience()
@Controller('/api/admin/v1')
export class PlanGearAdminController {
  @Get('gear-models')
  @ApiOperation({
    operationId: 'PlanGearAdminController_getGearModels',
    summary: 'DRAFT · GET /api/admin/v1/gear-models',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_gear:read')
  @ApiDataResponse(GearModelDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getGearModels(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'gear',
      operationId: 'PlanGearAdminController_getGearModels',
    });
  }

  @Post('gear-models')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGearAdminController_postGearModels',
    summary: 'DRAFT · POST /api/admin/v1/gear-models',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_gear:write')
  @HttpCode(200)
  @ApiDataResponse(GearModelDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postGearModels(@Body() _input: GearModelInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'gear',
      operationId: 'PlanGearAdminController_postGearModels',
    });
  }

  @Delete('gear-models/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGearAdminController_deleteGearModelsId',
    summary: 'DRAFT · DELETE /api/admin/v1/gear-models/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_gear:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PlanOkDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  deleteGearModelsId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'gear',
      operationId: 'PlanGearAdminController_deleteGearModelsId',
    });
  }

  @Get('gear-models/:id')
  @ApiOperation({
    operationId: 'PlanGearAdminController_getGearModelsId',
    summary: 'DRAFT · GET /api/admin/v1/gear-models/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_gear:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(GearModelDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getGearModelsId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'gear',
      operationId: 'PlanGearAdminController_getGearModelsId',
    });
  }

  @Patch('gear-models/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGearAdminController_patchGearModelsId',
    summary: 'DRAFT · PATCH /api/admin/v1/gear-models/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_gear:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(GearModelDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchGearModelsId(@Body() _input: GearModelPatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'gear',
      operationId: 'PlanGearAdminController_patchGearModelsId',
    });
  }

  @Post('gear-models/:id/offline')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGearAdminController_postGearModelsIdOffline',
    summary: 'DRAFT · POST /api/admin/v1/gear-models/{id}/offline',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_gear:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(GearModelDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postGearModelsIdOffline(@Body() _input: PlanVersionDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'gear',
      operationId: 'PlanGearAdminController_postGearModelsIdOffline',
    });
  }

  @Post('gear-models/:id/publish')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGearAdminController_postGearModelsIdPublish',
    summary: 'DRAFT · POST /api/admin/v1/gear-models/{id}/publish',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_gear:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(GearModelDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postGearModelsIdPublish(@Body() _input: PlanVersionDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'gear',
      operationId: 'PlanGearAdminController_postGearModelsIdPublish',
    });
  }
}
