import { Controller, Get, Patch, Req, Param, Query, Body, Header, HttpCode } from '@nestjs/common';
import { ApiOperation, ApiExtension, ApiTags } from '@nestjs/swagger';
import { ApiDataResponse } from '../../common/openapi';
import { PlanMutation, planWrite } from '../../common/plan-mutation';
import { HttpRequest } from '../../common/http';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { Idempotency } from '../../common/redis-tools';
import { Companion } from '../../domain/ecosystem/companion';
import {
  CompanionQueryDto,
  CompanionTaskDto,
  CompanionAssignDto,
} from '../../domain/ecosystem/companion.dto';
import { ScopeAssigneeDto } from '../../domain/ecosystem/identity.dto';
@ApiTags('Plan · companion · admin')
@AdminAudience()
@Controller('/api/admin/v1')
export class PlanCompanionAdminController {
  constructor(
    private readonly companion: Companion,
    private readonly idem: Idempotency,
  ) {}
  @Get('companion-handoffs')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_companion:read')
  @ApiOperation({ operationId: 'PlanCompanionAdminController_tasks' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CompanionTaskDto, { page: true })
  tasks(@Req() req: HttpRequest, @Query() q: CompanionQueryDto) {
    return this.companion.tasks(req.principal!, q);
  }
  @Get('companion-handoffs/:id')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_companion:read')
  @ApiOperation({ operationId: 'PlanCompanionAdminController_task' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CompanionTaskDto)
  task(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.companion.tasks(req.principal!, new CompanionQueryDto(), id);
  }
  @Get('companion-handoffs/:id/teachers')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_companion:read')
  @ApiOperation({ operationId: 'PlanCompanionAdminController_teachers' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ScopeAssigneeDto, { array: true })
  teachers(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.companion.assignees(req.principal!, id);
  }
  @Patch('companion-handoffs/:id')
  @HttpCode(200)
  @PlanMutation()
  @TransactionalAudit()
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_companion:write')
  @ApiOperation({ operationId: 'PlanCompanionAdminController_assign' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CompanionTaskDto)
  assign(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: CompanionAssignDto) {
    return planWrite(this.idem, req, () =>
      this.companion.assign(req.principal!, id, input, auditActor(req)),
    );
  }
}
