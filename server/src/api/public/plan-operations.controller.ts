import { PlanMutation } from '../../common/plan-mutation';
import { Controller, Body, Post, HttpCode } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension, ApiResponse } from '@nestjs/swagger';
import { ApiDataResponse } from '../../common/openapi';
import { ErrorResponseDto } from '../../common/response.dto';
import { BizException } from '../../common/errors/biz.exception';
import { ActivityEventInputDto, ActivityReceiptDto } from '../../domain/ecosystem/operations.dto';

@ApiTags('Plan · operations · public')
@Controller('/api/v1')
export class PlanOperationsPublicController {
  @Post('activity-events')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOperationsPublicController_postActivityEvents',
    summary: 'DRAFT · POST /api/v1/activity-events',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiDataResponse(ActivityReceiptDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postActivityEvents(@Body() _input: ActivityEventInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'operations',
      operationId: 'PlanOperationsPublicController_postActivityEvents',
    });
  }
}
