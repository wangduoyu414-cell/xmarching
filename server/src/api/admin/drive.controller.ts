import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags, ApiProperty, OmitType } from '@nestjs/swagger';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import { ApiDataResponse } from '../../common/openapi';
import { AdminAudience, RequirePermissions } from '../../common/security';
import {
  DriveAdminDto,
  DriveOrdersDto,
  DriveQueryDto,
  DriveSettingsDto,
} from '../../domain/drive/drive.dto';
import { DriveOrders } from '../../domain/drive/orders';
import { DriveSettings } from '../../domain/drive/settings';
import {
  AdminPaymentRecordDto,
  OnlineRefundDto,
  PaymentViewDto,
} from '../../domain/payments/payment.dto';
import { Payments } from '../../domain/payments/payments';

class DriveReceiptDto extends OmitType(PaymentViewDto, ['businessType'] as const) {
  @ApiProperty({ enum: ['DRIVE_ORDER'] }) businessType!: string;
}
class DrivePaymentRecordDto extends OmitType(AdminPaymentRecordDto, ['businessType'] as const) {
  @ApiProperty({ enum: ['DRIVE_ORDER'] }) businessType!: string;
}
@ApiTags('Project drive administration')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/drive')
export class AdminDriveController {
  constructor(
    private readonly settings: DriveSettings,
    private readonly orders: DriveOrders,
    private readonly payments: Payments,
  ) {}
  @Get('settings')
  @RequirePermissions('setting:read')
  @Header('Cache-Control', 'no-store')
  @ApiDataResponse(DriveAdminDto)
  details() {
    return this.settings.admin();
  }
  @Put('settings')
  @RequirePermissions('setting:write')
  @ApiDataResponse(DriveAdminDto)
  save(@Req() req: HttpRequest, @Body() input: DriveSettingsDto) {
    return this.settings.save(input, auditActor(req));
  }
  @Get('orders')
  @RequirePermissions('order:read')
  @Header('Cache-Control', 'no-store')
  @ApiDataResponse(DriveOrdersDto)
  list(@Query() q: DriveQueryDto) {
    return this.orders.list(q);
  }
  @Get('orders/:id/payments')
  @RequirePermissions('order:read')
  @ApiDataResponse(DrivePaymentRecordDto, { array: true })
  history(@Param('id') id: string) {
    return this.payments.history('DRIVE_ORDER', id);
  }
  @Post('orders/:id/payments/:paymentId/refresh')
  @HttpCode(200)
  @RequirePermissions('order:process')
  @ApiDataResponse(DriveReceiptDto)
  refresh(@Param('id') id: string, @Param('paymentId') paymentId: string) {
    return this.payments.refresh('DRIVE_ORDER', id, paymentId);
  }
  @Post('orders/:id/payment/refund')
  @HttpCode(200)
  @RequirePermissions('order:process')
  @ApiDataResponse(DriveReceiptDto)
  refund(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: OnlineRefundDto) {
    return this.payments.refund('DRIVE_ORDER', id, input, auditActor(req));
  }
}
