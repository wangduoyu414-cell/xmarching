import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiExtension, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { ApiXlsxResponse, sendWorkbook } from '../../common/exports';
import { HttpRequest } from '../../common/http';
import { ApiDataResponse } from '../../common/openapi';
import { PlanMutation, planWrite } from '../../common/plan-mutation';
import { Idempotency } from '../../common/redis-tools';
import { TeachingReports } from '../../domain/courses/teaching-reports';
import {
  TeachingReportCreateDto,
  TeachingReportDto,
  TeachingReportPatchDto,
  TeachingReportQueryDto,
} from '../../domain/courses/teaching-reports.dto';
import { AdminAudience, RequirePermissions } from '../../common/security';
@ApiTags('Teaching reports')
@AdminAudience()
@Controller('/api/admin/v1/teaching-reports')
export class TeachingReportsAdminController {
  constructor(
    private readonly service: TeachingReports,
    private readonly idem: Idempotency,
  ) {}
  @Get('')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:read')
  @ApiOperation({ operationId: 'TeachingReportsAdminController_list' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(TeachingReportDto, { page: true })
  list(@Req() req: HttpRequest, @Query() q: TeachingReportQueryDto) {
    return this.service.list(req.principal!, q);
  }
  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:read')
  @ApiOperation({ operationId: 'TeachingReportsAdminController_get' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(TeachingReportDto)
  get(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.service.get(req.principal!, id);
  }
  @Post('')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiOperation({ operationId: 'TeachingReportsAdminController_create' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(TeachingReportDto)
  async create(@Req() req: HttpRequest, @Body() input: TeachingReportCreateDto) {
    await this.service.authorizeMutation(req.principal!, input.teamId);
    return planWrite(this.idem, req, () =>
      this.service.create(req.principal!, input, auditActor(req)),
    );
  }
  @Patch(':id')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiOperation({ operationId: 'TeachingReportsAdminController_update' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(TeachingReportDto)
  async update(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: TeachingReportPatchDto,
  ) {
    await this.service.authorizeMutation(req.principal!, undefined, id);
    return planWrite(this.idem, req, () =>
      this.service.update(req.principal!, id, input, auditActor(req)),
    );
  }
  @Get(':id/export')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:read')
  @ApiOperation({ operationId: 'TeachingReportsAdminController_export' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiXlsxResponse()
  @TransactionalAudit()
  async export(@Req() req: HttpRequest, @Param('id') id: string, @Res() res: Response) {
    sendWorkbook(
      res,
      'teaching-report',
      await this.service.export(req.principal!, id, auditActor(req)),
    );
  }
}
