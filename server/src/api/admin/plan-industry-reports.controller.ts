import {
  Controller,
  Get,
  Post,
  Patch,
  Req,
  Query,
  Param,
  Body,
  HttpCode,
  Header,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import { Idempotency } from '../../common/redis-tools';
import { PlanMutation, planWrite } from '../../common/plan-mutation';
import { IndustryReports } from '../../domain/ecosystem/industry-reports';
import {
  IndustryReportDto,
  IndustryReportInputDto,
  IndustryReportPatchDto,
  IndustryReportStatusDto,
  IndustryReportQueryDto,
} from '../../domain/ecosystem/industry-reports.dto';
@ApiTags('Industry reports')
@AdminAudience()
@Controller('/api/admin/v1')
export class PlanIndustryReportsAdminController {
  constructor(
    private readonly service: IndustryReports,
    private readonly idem: Idempotency,
  ) {}
  @Get('industry-reports')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_operations:read')
  @ApiOperation({ operationId: 'PlanIndustryReportsAdminController_list' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(IndustryReportDto, { page: true })
  list(@Req() req: HttpRequest, @Query() q: IndustryReportQueryDto) {
    return this.service.list(req.principal!, q);
  }
  @Get('industry-reports/:id')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_operations:read')
  @ApiOperation({ operationId: 'PlanIndustryReportsAdminController_detail' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(IndustryReportDto)
  detail(@Req() req: HttpRequest, @Param('id') id: string, @Query() q: IndustryReportQueryDto) {
    return this.service.list(req.principal!, q, id);
  }
  @Post('industry-reports')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_operations:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiOperation({ operationId: 'PlanIndustryReportsAdminController_create' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(IndustryReportDto)
  create(@Req() req: HttpRequest, @Body() input: IndustryReportInputDto) {
    return planWrite(this.idem, req, () =>
      this.service.save(req.principal!, input, auditActor(req)),
    );
  }
  @Patch('industry-reports/:id')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_operations:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiOperation({ operationId: 'PlanIndustryReportsAdminController_edit' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(IndustryReportDto)
  edit(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: IndustryReportPatchDto) {
    return planWrite(this.idem, req, () =>
      this.service.save(req.principal!, input, auditActor(req), id),
    );
  }
  @Post('industry-reports/:id/status')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_operations:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiOperation({ operationId: 'PlanIndustryReportsAdminController_status' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(IndustryReportDto)
  status(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: IndustryReportStatusDto) {
    return planWrite(this.idem, req, () =>
      this.service.status(req.principal!, id, input, auditActor(req)),
    );
  }
}
