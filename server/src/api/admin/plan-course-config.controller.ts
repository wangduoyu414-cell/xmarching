import { PlanMutation, planWrite } from '../../common/plan-mutation';
import { Body, Controller, Get, Put, Param, Req } from '@nestjs/common';
import { ApiExtension, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { Idempotency } from '../../common/redis-tools';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import { Curriculum } from '../../domain/courses/curriculum';
import {
  LearnCourseConfigDto,
  LearnCourseConfigInputDto,
} from '../../domain/ecosystem/course-config.dto';
@ApiTags('Plan · learning · admin')
@AdminAudience()
@Controller('api/admin/v1/courses/:id/learn-config')
export class PlanCourseConfigAdminController {
  constructor(
    private readonly curriculum: Curriculum,
    private readonly idem: Idempotency,
  ) {}
  @Get()
  @ApiOperation({ operationId: 'PlanCourseConfigAdminController_get' })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_learning:read')
  @ApiDataResponse(LearnCourseConfigDto)
  get(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.curriculum.config(req.principal!, id);
  }
  @Put()
  @PlanMutation()
  @TransactionalAudit()
  @ApiOperation({ operationId: 'PlanCourseConfigAdminController_put' })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_learning:write')
  @ApiDataResponse(LearnCourseConfigDto)
  put(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: LearnCourseConfigInputDto) {
    return planWrite(this.idem, req, () =>
      this.curriculum.configure(req.principal!, id, input, auditActor(req)),
    );
  }
}
