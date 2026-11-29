import { Controller, Get, Header, Query, Req } from '@nestjs/common';
import { ApiExtension, ApiOperation, ApiTags } from '@nestjs/swagger';
import { HttpRequest } from '../../common/http';
import { ApiDataResponse } from '../../common/openapi';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { Assessments } from '../../domain/courses/assessments';
import { AssessmentQueryDto } from '../../domain/courses/assessments.dto';
import { AssessmentDto } from '../../domain/ecosystem/learning.dto';
@ApiTags('Learning assessments · admin')
@AdminAudience()
@Controller('/api/admin/v1')
export class AssessmentsAdminController {
  constructor(private readonly assessments: Assessments) {}
  @Get('assessments')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:read')
  @ApiOperation({ operationId: 'AssessmentsAdminController_list' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(AssessmentDto, { page: true })
  list(@Req() req: HttpRequest, @Query() q: AssessmentQueryDto) {
    return this.assessments.list(req.principal!, q);
  }
}
