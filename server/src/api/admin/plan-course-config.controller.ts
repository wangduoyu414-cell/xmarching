import { PlanMutation } from '../../common/plan-mutation';
import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiExtension, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { ErrorResponseDto } from '../../common/response.dto';
import { BizException } from '../../common/errors/biz.exception';
import {
  LearnCourseConfigDto,
  LearnCourseConfigInputDto,
} from '../../domain/ecosystem/course-config.dto';

@ApiTags('Plan · learning · admin')
@AdminAudience()
@Controller('api/admin/v1/courses/:id/learn-config')
export class PlanCourseConfigAdminController {
  @Get()
  @ApiOperation({ operationId: 'PlanCourseConfigAdminController_get' })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'id', type: String })
  @RequirePermissions('ecosystem_learning:read')
  @ApiDataResponse(LearnCourseConfigDto)
  @ApiResponse({ status: 501, type: ErrorResponseDto })
  get() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanCourseConfigAdminController_get',
    });
  }

  @Put()
  @PlanMutation()
  @ApiOperation({ operationId: 'PlanCourseConfigAdminController_put' })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'id', type: String })
  @RequirePermissions('ecosystem_learning:write')
  @ApiDataResponse(LearnCourseConfigDto)
  @ApiResponse({ status: 501, type: ErrorResponseDto })
  put(@Body() _input: LearnCourseConfigInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanCourseConfigAdminController_put',
    });
  }
}
