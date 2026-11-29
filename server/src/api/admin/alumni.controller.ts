import { Body, Controller, Get, Header, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { ApiExtension, ApiOperation, ApiTags } from '@nestjs/swagger';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import { ApiDataResponse } from '../../common/openapi';
import { PlanMutation, planWrite } from '../../common/plan-mutation';
import { Idempotency } from '../../common/redis-tools';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { Alumni } from '../../domain/ecosystem/alumni';
import {
  GraduationInputDto,
  GraduationMemberDto,
  GraduationQueryDto,
  GraduationRevokeDto,
} from '../../domain/ecosystem/alumni.dto';
@ApiTags('Alumni · admin')
@AdminAudience()
@Controller('/api/admin/v1')
export class AlumniAdminController {
  constructor(
    private readonly alumni: Alumni,
    private readonly idem: Idempotency,
  ) {}
  @Header('Cache-Control', 'no-store')
  @Get('teams/:id/graduations')
  @RequirePermissions('ecosystem_schools:read')
  @ApiOperation({ operationId: 'AlumniAdminController_members' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(GraduationMemberDto, { page: true })
  members(@Req() req: HttpRequest, @Param('id') id: string, @Query() q: GraduationQueryDto) {
    return this.alumni.list(req.principal!, q, id, q.state);
  }
  @Header('Cache-Control', 'no-store')
  @Post('teams/:id/graduations')
  @HttpCode(200)
  @PlanMutation()
  @TransactionalAudit()
  @RequirePermissions('ecosystem_schools:write')
  @ApiOperation({ operationId: 'AlumniAdminController_graduate' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(GraduationMemberDto, { array: true })
  graduate(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: GraduationInputDto) {
    return planWrite(this.idem, req, () =>
      this.alumni.graduate(req.principal!, id, input, auditActor(req)),
    );
  }
  @Header('Cache-Control', 'no-store')
  @Post('team-members/:id/graduation/revoke')
  @HttpCode(200)
  @PlanMutation()
  @TransactionalAudit()
  @RequirePermissions('ecosystem_schools:write')
  @ApiOperation({ operationId: 'AlumniAdminController_revoke' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(GraduationMemberDto)
  revoke(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: GraduationRevokeDto) {
    return planWrite(this.idem, req, () =>
      this.alumni.revoke(req.principal!, id, input, auditActor(req)),
    );
  }
}
