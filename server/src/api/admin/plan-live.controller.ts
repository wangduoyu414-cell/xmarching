import { PlanMutation } from '../../common/plan-mutation';
import { Controller, Body, Query, Get, Post, Patch, HttpCode } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension, ApiParam, ApiResponse } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { ErrorResponseDto } from '../../common/response.dto';
import { BizException } from '../../common/errors/biz.exception';
import {
  LiveSessionInputDto,
  LiveSessionPatchDto,
  LiveSessionDto,
} from '../../domain/ecosystem/live.dto';
import { PlanListQueryDto } from '../../domain/ecosystem/shared.dto';

@ApiTags('Plan · live · admin')
@AdminAudience()
@Controller('/api/admin/v1')
export class PlanLiveAdminController {
  @Get('live-sessions')
  @ApiOperation({
    operationId: 'PlanLiveAdminController_getLiveSessions',
    summary: 'DRAFT · GET /api/admin/v1/live-sessions',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_live:read')
  @ApiDataResponse(LiveSessionDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getLiveSessions(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'live',
      operationId: 'PlanLiveAdminController_getLiveSessions',
    });
  }

  @Post('live-sessions')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLiveAdminController_postLiveSessions',
    summary: 'DRAFT · POST /api/admin/v1/live-sessions',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_live:write')
  @HttpCode(200)
  @ApiDataResponse(LiveSessionDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postLiveSessions(@Body() _input: LiveSessionInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'live',
      operationId: 'PlanLiveAdminController_postLiveSessions',
    });
  }

  @Get('live-sessions/:id')
  @ApiOperation({
    operationId: 'PlanLiveAdminController_getLiveSessionsId',
    summary: 'DRAFT · GET /api/admin/v1/live-sessions/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_live:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(LiveSessionDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getLiveSessionsId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'live',
      operationId: 'PlanLiveAdminController_getLiveSessionsId',
    });
  }

  @Patch('live-sessions/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLiveAdminController_patchLiveSessionsId',
    summary: 'DRAFT · PATCH /api/admin/v1/live-sessions/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_live:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(LiveSessionDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchLiveSessionsId(@Body() _input: LiveSessionPatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'live',
      operationId: 'PlanLiveAdminController_patchLiveSessionsId',
    });
  }
}
