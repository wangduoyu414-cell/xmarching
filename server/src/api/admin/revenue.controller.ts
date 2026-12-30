import { Controller, Get, Query, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { Audit, auditActor, TransactionalAudit } from '../../common/audit';
import { ApiXlsxResponse, sendWorkbook } from '../../common/exports';
import { HttpRequest } from '../../common/http';
import { Settings } from '../../domain/site/settings';
import { Revenue } from '../../domain/orders/revenue';
import {
  MovementQueryDto,
  MovementViewDto,
  RevenueQueryDto,
  RevenueStatsDto,
} from '../../domain/orders/revenue.dto';
@ApiTags('Revenue')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/stats/revenue')
export class RevenueController {
  constructor(
    private readonly revenue: Revenue,
    private readonly settings: Settings,
    private readonly audit: Audit,
  ) {}
  @Get()
  @RequirePermissions('revenue:read')
  @ApiDataResponse(RevenueStatsDto)
  async view(@Query() q: RevenueQueryDto, @Req() req: HttpRequest) {
    return this.revenue.view(q, await this.settings.language(req));
  }
  @Get('movements')
  @RequirePermissions('revenue:read')
  @ApiDataResponse(MovementViewDto)
  movements(@Query() q: MovementQueryDto) {
    return this.revenue.movementView(q);
  }
  @Get('movements/export')
  @RequirePermissions('revenue:export')
  @ApiXlsxResponse()
  async exportMovements(
    @Query() q: MovementQueryDto,
    @Req() req: HttpRequest,
    @Res() res: Response,
  ) {
    const result = await this.revenue.movementExport(q);
    await this.audit.write({
      ...auditActor(req),
      action: 'revenue.movements.export',
      resourceType: 'revenue',
      after: { count: result.count, filter: q },
    });
    sendWorkbook(res, 'movements', result.buffer);
  }
  @Get('export')
  @RequirePermissions('revenue:export')
  @ApiXlsxResponse()
  async export(@Query() q: RevenueQueryDto, @Req() req: HttpRequest, @Res() res: Response) {
    const result = await this.revenue.export(q, q.lang === 'en' ? 'en' : 'zh-CN');
    await this.audit.write({
      ...auditActor(req),
      action: 'revenue.export',
      resourceType: 'revenue',
      after: { count: result.count, filter: q },
    });
    sendWorkbook(res, 'revenue', result.buffer);
  }
}
