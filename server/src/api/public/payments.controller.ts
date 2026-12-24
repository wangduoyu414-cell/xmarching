import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import { Public, ProviderCallback, RequireConsents } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import type { Response } from 'express';
import { HttpRequest } from '../../common/http';
import { OkDto } from '../../common/response.dto';
import { Payments } from '../../domain/payments/payments';
import {
  PayDto,
  PaymentCallbackDto,
  PaymentViewDto,
  PaymentOptionsQuery,
  PaymentOptionsDto,
} from '../../domain/payments/payment.dto';
@ApiTags('Online payments')
@Controller('api/v1')
export class PaymentsController {
  constructor(private readonly payments: Payments) {}
  @Public()
  @Get('payment-options')
  @Header('Cache-Control', 'no-store')
  @ApiDataResponse(PaymentOptionsDto)
  options(@Query() q: PaymentOptionsQuery) {
    return this.payments.channels.options(q.businessType);
  }
  @Post('orders/:no/payment/close')
  @HttpCode(200)
  @ApiDataResponse(PaymentViewDto, { nullable: true })
  closeOrder(@Param('no') no: string, @Req() req: HttpRequest) {
    return this.payments.close('ORDER', no, req.principal!.id);
  }
  @Post('registrations/:no/payment/close')
  @HttpCode(200)
  @ApiDataResponse(PaymentViewDto, { nullable: true })
  closeRegistration(@Param('no') no: string, @Req() req: HttpRequest) {
    return this.payments.close('REGISTRATION', no, req.principal!.id);
  }
  @Public()
  @ProviderCallback()
  @Post('payments/notify/alipay')
  @HttpCode(200)
  async alipay(@Body() form: Record<string, string>, @Res() res: Response) {
    await this.payments.notifyAli(form);
    res.type('text/plain').status(200).send('success');
  }
  @Public()
  @ProviderCallback()
  @Post('payments/notify/wechat')
  @HttpCode(204)
  async wechat(@Req() req: HttpRequest & { rawBody?: Buffer }, @Res() res: Response) {
    await this.payments.notifyWx(req.headers, req.rawBody?.toString('utf8') ?? '');
    res.status(204).end();
  }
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
