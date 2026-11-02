import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { Audit, auditActor, TransactionalAudit } from '../../common/audit';
import { ApiXlsxResponse, sendWorkbook } from '../../common/exports';
import { HttpRequest } from '../../common/http';
import { Settings } from '../../domain/site/settings';
import { Orders } from '../../domain/orders/orders';
import { OrderTransitions } from '../../domain/orders/transitions';
import { OrderReports } from '../../domain/orders/reports';
import {
  AdminOrderDto,
  OrderPatchDto,
  OrderQueryDto,
  OrderTransitionDto,
} from '../../domain/orders/order.dto';
@ApiTags('Order administration')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/orders')
export class AdminOrdersController {
  constructor(
    private readonly orders: Orders,
    private readonly transitions: OrderTransitions,
    private readonly reports: OrderReports,
    private readonly settings: Settings,
    private readonly audit: Audit,
  ) {}
  @Get()
  @RequirePermissions('order:read')
  @ApiDataResponse(AdminOrderDto, { page: true })
  async list(@Query() q: OrderQueryDto, @Req() req: HttpRequest) {
    return this.orders.list(q, await this.settings.language(req));
  }
  @Get('export')
  @RequirePermissions('order:export')
  @ApiXlsxResponse()
  async export(@Query() q: OrderQueryDto, @Req() req: HttpRequest, @Res() res: Response) {
    const result = await this.reports.export(q, req.query.lang === 'en' ? 'en' : 'zh-CN');
    await this.audit.write({
      ...auditActor(req),
      action: 'order.export',
      resourceType: 'orders',
      after: { count: result.count, filter: q },
    });
    sendWorkbook(res, 'orders', result.buffer);
  }
  @Get(':id')
  @RequirePermissions('order:read')
  @ApiDataResponse(AdminOrderDto)
  async detail(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.orders.detail(id, await this.settings.language(req));
  }
  @Patch(':id')
  @RequirePermissions('order:process')
  @ApiDataResponse(AdminOrderDto)
  async patch(@Param('id') id: string, @Body() input: OrderPatchDto, @Req() req: HttpRequest) {
    return this.transitions.patch(
      id,
      input.adminRemark,
      auditActor(req),
      await this.settings.language(req),
    );
  }
  @Post(':id/transition')
  @HttpCode(200)
  @RequirePermissions('order:process')
  @ApiDataResponse(AdminOrderDto)
  async transition(
    @Param('id') id: string,
    @Body() input: OrderTransitionDto,
    @Req() req: HttpRequest,
  ) {
    return this.transitions.transition(
      id,
      input,
      { type: 'ADMIN', id: req.principal!.id, audit: auditActor(req) },
      await this.settings.language(req),
    );
  }
}
