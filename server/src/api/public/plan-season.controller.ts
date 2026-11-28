import { PlanMutation } from '../../common/plan-mutation';
import { Controller, Body, Query, Get, Post, HttpCode } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension, ApiParam, ApiResponse } from '@nestjs/swagger';
import { Public } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { ErrorResponseDto } from '../../common/response.dto';
import { BizException } from '../../common/errors/biz.exception';
import {
  ResultsInquiryInputDto,
  ResultsInquiryDto,
  InquirySummaryDto,
} from '../../domain/ecosystem/season.dto';
import { PlanListQueryDto } from '../../domain/ecosystem/shared.dto';

@ApiTags('Plan · season · public')
@Controller('/api/v1')
export class PlanSeasonPublicController {
  @Get('me/inquiries')
  @ApiOperation({
    operationId: 'PlanSeasonPublicController_getMeInquiries',
    summary: 'DRAFT · GET /api/v1/me/inquiries',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiDataResponse(ResultsInquiryDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getMeInquiries(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'season',
      operationId: 'PlanSeasonPublicController_getMeInquiries',
    });
  }

  @Post('events/:id/inquiries')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanSeasonPublicController_postEventsIdInquiries',
    summary: 'DRAFT · POST /api/v1/events/{id}/inquiries',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ResultsInquiryDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postEventsIdInquiries(@Body() _input: ResultsInquiryInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'season',
      operationId: 'PlanSeasonPublicController_postEventsIdInquiries',
    });
  }

  @Get('events/:id/inquiry-summary')
  @ApiOperation({
    operationId: 'PlanSeasonPublicController_getEventsIdInquirySummary',
    summary: 'DRAFT · GET /api/v1/events/{id}/inquiry-summary',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @Public()
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(InquirySummaryDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getEventsIdInquirySummary() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'season',
      operationId: 'PlanSeasonPublicController_getEventsIdInquirySummary',
    });
  }
}
