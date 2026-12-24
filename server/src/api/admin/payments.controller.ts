import { Body, Controller, Get, Header, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { HttpRequest } from '../../common/http';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { Payments } from '../../domain/payments/payments';
import {
  OnlineRefundDto,
  ChannelStatusDto,
  AdminPaymentRecordDto,
  PaymentOptionsDto,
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
  @Get('payments/channels')
  @RequirePermissions('setting:read')
  @ApiDataResponse(ChannelStatusDto, { array: true })
  channels() {
    return this.payments.channels.describe();
  }
  @Get('payments/order-options')
  @RequirePermissions('setting:read')
  @Header('Cache-Control', 'no-store')
  @ApiDataResponse(PaymentOptionsDto)
  orderOptions() {
    return this.payments.channels.options('ORDER');
  }
  @Post('orders/:id/payments/:paymentId/refresh')
  @HttpCode(200)
  @RequirePermissions('order:process')
  @ApiDataResponse(PaymentViewDto)
  refreshOrder(@Param('id') id: string, @Param('paymentId') paymentId: string) {
    return this.payments.refresh('ORDER', id, paymentId);
  }
  @Post('registrations/:id/payments/:paymentId/refresh')
  @HttpCode(200)
  @RequirePermissions('registration:process')
  @ApiDataResponse(PaymentViewDto)
  refreshRegistration(@Param('id') id: string, @Param('paymentId') paymentId: string) {
    return this.payments.refresh('REGISTRATION', id, paymentId);
  }
  @Get('orders/:id/payments')
  @RequirePermissions('order:read')
  @ApiDataResponse(AdminPaymentRecordDto, { array: true })
  orderHistory(@Param('id') id: string) {
    return this.payments.history('ORDER', id);
  }
  @Get('registrations/:id/payments')
  @RequirePermissions('registration:read')
  @ApiDataResponse(AdminPaymentRecordDto, { array: true })
  registrationHistory(@Param('id') id: string) {
    return this.payments.history('REGISTRATION', id);
  }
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
