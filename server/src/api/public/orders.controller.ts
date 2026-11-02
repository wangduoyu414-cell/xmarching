import { Body, Controller, Get, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import { RequireConsents } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { HttpRequest } from '../../common/http';
import { Idempotency } from '../../common/redis-tools';
import { Settings } from '../../domain/site/settings';
import { Orders } from '../../domain/orders/orders';
import { OrderQuotes } from '../../domain/orders/quotes';
import { OrderTransitions } from '../../domain/orders/transitions';
import {
  MyOrderQueryDto,
  OrderInputDto,
  OrderQuoteDto,
  OrderQuoteInputDto,
  OrderViewDto,
} from '../../domain/orders/order.dto';
import { RegistrationCancelDto } from '../../domain/registrations/registration.dto';
@ApiTags('Orders')
@Controller('api/v1')
export class OrdersController {
  constructor(
    private readonly orders: Orders,
    private readonly quotes: OrderQuotes,
    private readonly transitions: OrderTransitions,
    private readonly settings: Settings,
    private readonly idem: Idempotency,
  ) {}
  @Post('orders/quote')
  @HttpCode(200)
  @ApiDataResponse(OrderQuoteDto)
  async quote(@Body() input: OrderQuoteInputDto, @Req() req: HttpRequest) {
    return this.quotes.quote(input, await this.settings.language(req));
  }
  @Post('orders')
  @RequireConsents()
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'UUID v4' })
  @ApiDataResponse(OrderViewDto, { status: 201 })
  async create(@Body() input: OrderInputDto, @Req() req: HttpRequest) {
    const lang = await this.settings.language(req);
    return (
      await this.idem.execute(
        'order:' + req.principal!.id,
        req.get('idempotency-key') ?? '',
        input,
        async () => ({ httpStatus: 201, body: await this.orders.create(input, req, lang) }),
      )
    ).body;
  }
  @Get('orders/:orderNo')
  @ApiDataResponse(OrderViewDto)
  async detail(@Param('orderNo') no: string, @Req() req: HttpRequest) {
    return this.orders.detail(no, await this.settings.language(req), req.principal!.id);
  }
  @Post('orders/:orderNo/cancel')
  @HttpCode(200)
  @ApiDataResponse(OrderViewDto)
  async cancel(
    @Param('orderNo') no: string,
    @Body() input: RegistrationCancelDto,
    @Req() req: HttpRequest,
  ) {
    return this.transitions.userAction(
      no,
      'CANCEL',
      req,
      await this.settings.language(req),
      input.reason,
    );
  }
  @Post('orders/:orderNo/receive')
  @HttpCode(200)
  @ApiDataResponse(OrderViewDto)
  async receive(@Param('orderNo') no: string, @Req() req: HttpRequest) {
    return this.transitions.userAction(no, 'COMPLETE', req, await this.settings.language(req));
  }
  @Get('me/orders')
  @ApiDataResponse(OrderViewDto, { page: true })
  async list(@Query() q: MyOrderQueryDto, @Req() req: HttpRequest) {
    return this.orders.list(q, await this.settings.language(req), req.principal!.id);
  }
}
