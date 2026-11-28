import { PlanMutation } from '../../common/plan-mutation';
import { Controller, Body, Get, Post, HttpCode } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension, ApiParam, ApiResponse } from '@nestjs/swagger';
import { ApiDataResponse } from '../../common/openapi';
import { ErrorResponseDto } from '../../common/response.dto';
import { BizException } from '../../common/errors/biz.exception';
import {
  CommunityReportInputDto,
  CommunityReportDto,
  SanctionDto,
  AppealInputDto,
  AppealDto,
} from '../../domain/ecosystem/moderation.dto';

@ApiTags('Plan · moderation · public')
@Controller('/api/v1')
export class PlanModerationPublicController {
  @Post('reports')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanModerationPublicController_postReports',
    summary: 'DRAFT · POST /api/v1/reports',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiDataResponse(CommunityReportDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postReports(@Body() _input: CommunityReportInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'moderation',
      operationId: 'PlanModerationPublicController_postReports',
    });
  }

  @Get('me/sanctions')
  @ApiOperation({
    operationId: 'PlanModerationPublicController_getMeSanctions',
    summary: 'DRAFT · GET /api/v1/me/sanctions',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiDataResponse(SanctionDto, { array: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getMeSanctions() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'moderation',
      operationId: 'PlanModerationPublicController_getMeSanctions',
    });
  }

  @Post('moderation-cases/:id/appeal')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanModerationPublicController_postModerationCasesIdAppeal',
    summary: 'DRAFT · POST /api/v1/moderation-cases/{id}/appeal',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(AppealDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postModerationCasesIdAppeal(@Body() _input: AppealInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'moderation',
      operationId: 'PlanModerationPublicController_postModerationCasesIdAppeal',
    });
  }
}
