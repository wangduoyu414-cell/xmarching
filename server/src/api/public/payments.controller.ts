import { Body, Controller, Get, HttpCode, Param, Post, Req } from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import { Public, ProviderCallback, RequireConsents } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { HttpRequest } from '../../common/http';
import { OkDto } from '../../common/response.dto';
import { Payments } from '../../domain/payments/payments';
import { PayDto, PaymentCallbackDto, PaymentViewDto } from '../../domain/payments/payment.dto';
@ApiTags('Online payments (local MOCK)')
@Controller('api/v1')
export class PaymentsController {
  constructor(private readonly payments: Payments) {}
  @Post('orders/:no/pay')
  @HttpCode(200)
  @RequireConsents()
  @ApiDataResponse(PaymentViewDto)
  orderPay(@Param('no') no: string, @Body() input: PayDto, @Req() req: HttpRequest) {
    return this.payments.pay('ORDER', no, input, req);
  }
  @Get('orders/:no/payment-status')
  @ApiDataResponse(PaymentViewDto, { nullable: true })
  orderStatus(@Param('no') no: string, @Req() req: HttpRequest) {
    return this.payments.status('ORDER', no, req.principal!.id);
  }
  @Post('registrations/:no/pay')
  @HttpCode(200)
  @RequireConsents()
  @ApiDataResponse(PaymentViewDto)
  registrationPay(@Param('no') no: string, @Body() input: PayDto, @Req() req: HttpRequest) {
    return this.payments.pay('REGISTRATION', no, input, req);
  }
  @Get('registrations/:no/payment-status')
  @ApiDataResponse(PaymentViewDto, { nullable: true })
  registrationStatus(@Param('no') no: string, @Req() req: HttpRequest) {
    return this.payments.status('REGISTRATION', no, req.principal!.id);
  }
  @Public()
  @ProviderCallback()
  @Post('payments/callback/:provider')
  @HttpCode(200)
  @ApiDataResponse(OkDto)
  @ApiHeader({
    name: 'X-Signature',
    required: true,
    description: 'MOCK HMAC-SHA256 over payment:v1: + raw JSON bytes',
  })
  callback(
    @Param('provider') provider: string,
    @Body() input: PaymentCallbackDto,
    @Req() req: HttpRequest & { rawBody?: Buffer },
  ) {
    return this.payments.callback(
      provider,
      input,
      req.rawBody?.toString('utf8') ?? '',
      req.get('x-signature') ?? '',
    );
  }
}
