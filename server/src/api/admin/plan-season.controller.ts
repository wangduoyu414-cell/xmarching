import { PlanMutation } from '../../common/plan-mutation';
import { Controller, Body, Query, Get, Post, Put, HttpCode } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension, ApiParam, ApiResponse } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { ErrorResponseDto } from '../../common/response.dto';
import { BizException } from '../../common/errors/biz.exception';
import {
  ResultsInquiryDto,
  InquiryAnswerInputDto,
  ContentPackInputDto,
  ContentPackDto,
} from '../../domain/ecosystem/season.dto';
import { PlanVersionDto, PlanListQueryDto } from '../../domain/ecosystem/shared.dto';

@ApiTags('Plan · season · admin')
@AdminAudience()
@Controller('/api/admin/v1')
export class PlanSeasonAdminController {
  @Get('inquiries')
  @ApiOperation({
    operationId: 'PlanSeasonAdminController_getInquiries',
    summary: 'DRAFT · GET /api/admin/v1/inquiries',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_season:read')
  @ApiDataResponse(ResultsInquiryDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getInquiries(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'season',
      operationId: 'PlanSeasonAdminController_getInquiries',
    });
  }

  @Get('inquiries/:id')
  @ApiOperation({
    operationId: 'PlanSeasonAdminController_getInquiriesId',
    summary: 'DRAFT · GET /api/admin/v1/inquiries/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_season:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ResultsInquiryDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getInquiriesId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'season',
      operationId: 'PlanSeasonAdminController_getInquiriesId',
    });
  }

  @Get('events/:id/content-pack')
  @ApiOperation({
    operationId: 'PlanSeasonAdminController_getEventsIdContentPack',
    summary: 'DRAFT · GET /api/admin/v1/events/{id}/content-pack',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_season:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ContentPackDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getEventsIdContentPack() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'season',
      operationId: 'PlanSeasonAdminController_getEventsIdContentPack',
    });
  }

  @Put('events/:id/content-pack')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanSeasonAdminController_putEventsIdContentPack',
    summary: 'DRAFT · PUT /api/admin/v1/events/{id}/content-pack',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_season:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ContentPackDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  putEventsIdContentPack(@Body() _input: ContentPackInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'season',
      operationId: 'PlanSeasonAdminController_putEventsIdContentPack',
    });
  }

  @Post('inquiries/:id/answer')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanSeasonAdminController_postInquiriesIdAnswer',
    summary: 'DRAFT · POST /api/admin/v1/inquiries/{id}/answer',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_season:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ResultsInquiryDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postInquiriesIdAnswer(@Body() _input: InquiryAnswerInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'season',
      operationId: 'PlanSeasonAdminController_postInquiriesIdAnswer',
    });
  }

  @Post('events/:id/content-pack/publish')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanSeasonAdminController_postEventsIdContentPackPublish',
    summary: 'DRAFT · POST /api/admin/v1/events/{id}/content-pack/publish',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_season:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ContentPackDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postEventsIdContentPackPublish(@Body() _input: PlanVersionDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'season',
      operationId: 'PlanSeasonAdminController_postEventsIdContentPackPublish',
    });
  }
}
