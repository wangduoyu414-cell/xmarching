import { Body, Controller, Get, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { HttpRequest } from '../../common/http';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { Payments } from '../../domain/payments/payments';
import {
  OnlineRefundDto,
  PaymentViewDto,
  ReconciliationDto,
  ReconcileQueryDto,
} from '../../domain/payments/payment.dto';
@ApiTags('Online payment administration')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1')
export class AdminPaymentsController {
  constructor(private readonly payments: Payments) {}
  @Get('orders/:id/payment')
  @RequirePermissions('order:read')
  @ApiDataResponse(PaymentViewDto, { nullable: true })
  order(@Param('id') id: string) {
    return this.payments.status('ORDER', id, undefined, true);
  }
  @Post('orders/:id/payment/refund')
  @HttpCode(200)
  @RequirePermissions('order:process')
  @ApiDataResponse(PaymentViewDto)
  refundOrder(@Param('id') id: string, @Body() input: OnlineRefundDto, @Req() req: HttpRequest) {
    return this.payments.refund('ORDER', id, input, auditActor(req));
  }
  @Get('registrations/:id/payment')
  @RequirePermissions('registration:read')
  @ApiDataResponse(PaymentViewDto, { nullable: true })
  registration(@Param('id') id: string) {
    return this.payments.status('REGISTRATION', id, undefined, true);
  }
  @Post('registrations/:id/payment/refund')
  @HttpCode(200)
  @RequirePermissions('registration:process')
  @ApiDataResponse(PaymentViewDto)
  refundRegistration(
    @Param('id') id: string,
    @Body() input: OnlineRefundDto,
    @Req() req: HttpRequest,
  ) {
    return this.payments.refund('REGISTRATION', id, input, auditActor(req));
  }
  @Get('payments/reconciliation')
  @RequirePermissions('revenue:read')
  @ApiDataResponse(ReconciliationDto)
  reconcile(@Query() q: ReconcileQueryDto) {
    return this.payments.reconcile(q.date);
  }
}
