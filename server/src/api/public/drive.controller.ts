import { Body, Controller, Get, Header, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { BizException } from '../../common/errors/biz.exception';
import { HttpRequest } from '../../common/http';
import { ApiDataResponse } from '../../common/openapi';
import { PaginationDto } from '../../common/pagination';
import { PlanMutation, planWrite } from '../../common/plan-mutation';
import { Idempotency } from '../../common/redis-tools';
import { RequireConsents } from '../../common/security';
import { learningPaymentView } from '../../domain/courses/learning-payment';
import {
  DriveCheckoutDto,
  DriveFileDto,
  DriveOrderDto,
  DriveOrdersDto,
  DriveQueryDto,
  DriveRenameDto,
  DriveUploadDto,
  DriveVersionDto,
  DriveViewDto,
} from '../../domain/drive/drive.dto';
import { DriveFiles } from '../../domain/drive/files';
import { DriveOrders } from '../../domain/drive/orders';
import { PlanPaymentDto } from '../../domain/ecosystem/shared.dto';
import { FileUrlDto, UploadPolicyDto } from '../../domain/files/dto';
import { PayDto } from '../../domain/payments/payment.dto';
import { Payments } from '../../domain/payments/payments';
import { Db } from '../../infra/prisma';

@ApiTags('Personal project drive')
@Controller('api/v1/me/drive')
export class DriveController {
  constructor(
    private readonly files: DriveFiles,
    private readonly orders: DriveOrders,
    private readonly payments: Payments,
    private readonly idem: Idempotency,
    private readonly db: Db,
  ) {}
  @Get()
  @Header('Cache-Control', 'private, no-store')
  @ApiDataResponse(DriveViewDto)
  list(@Req() req: HttpRequest, @Query() q: DriveQueryDto) {
    return this.files.list(req.principal!, q, req.get('user-agent') ?? '');
  }
  @Post('uploads')
  @HttpCode(200)
  @RequireConsents()
  @PlanMutation()
  @ApiDataResponse(UploadPolicyDto)
  reserve(@Req() req: HttpRequest, @Body() input: DriveUploadDto) {
    return planWrite(this.idem, req, () => this.files.reserve(req.principal!, input));
  }
  @Post('files/:id/complete')
  @HttpCode(200)
  @RequireConsents()
  @ApiDataResponse(DriveFileDto)
  complete(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.files.complete(req.principal!, id);
  }
  @Post('files/:id/rename')
  @HttpCode(200)
  @PlanMutation()
  @ApiDataResponse(DriveFileDto)
  rename(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: DriveRenameDto) {
    return planWrite(this.idem, req, () => this.files.rename(req.principal!, id, input));
  }
  @Post('files/:id/remove')
  @HttpCode(200)
  @PlanMutation()
  @ApiDataResponse(DriveFileDto)
  remove(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: DriveVersionDto) {
    return planWrite(this.idem, req, () => this.files.remove(req.principal!, id, input.version));
  }
  @Get('files/:id/download')
  @Header('Cache-Control', 'private, no-store')
  @ApiDataResponse(FileUrlDto)
  download(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.files.download(req.principal!, id);
  }
  @Get('orders')
  @Header('Cache-Control', 'private, no-store')
  @ApiDataResponse(DriveOrdersDto)
  history(@Req() req: HttpRequest, @Query() q: PaginationDto) {
    return this.orders.list(q, req.principal!.id, req.get('user-agent') ?? '');
  }
  @Post('orders')
  @HttpCode(200)
  @RequireConsents()
  @PlanMutation()
  @ApiDataResponse(DriveOrderDto)
  create(@Req() req: HttpRequest, @Body() input: DriveCheckoutDto) {
    return planWrite(this.idem, req, () =>
      this.orders.create(req.principal!, input, req.get('user-agent') ?? ''),
    );
  }
  @Post('orders/:id/pay')
  @HttpCode(200)
  @RequireConsents()
  @PlanMutation()
  @ApiDataResponse(PlanPaymentDto)
  pay(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: PayDto) {
    return planWrite(this.idem, req, async () =>
      learningPaymentView(await this.payments.pay('DRIVE_ORDER', id, input, req)),
    );
  }
  @Get('orders/:id/payment')
  @Header('Cache-Control', 'private, no-store')
  @ApiDataResponse(PlanPaymentDto, { nullable: true })
  async payment(@Req() req: HttpRequest, @Param('id') id: string) {
    if (await this.orders.hidden(this.db.client, req.get('user-agent') ?? ''))
      throw new BizException('POLICY_DENIED');
    return learningPaymentView(await this.payments.status('DRIVE_ORDER', id, req.principal!.id));
  }
  @Post('orders/:id/cancel')
  @HttpCode(200)
  @PlanMutation()
  @ApiDataResponse(DriveOrderDto)
  cancel(@Req() req: HttpRequest, @Param('id') id: string) {
    return planWrite(this.idem, req, async () => {
      await this.payments.close('DRIVE_ORDER', id, req.principal!.id);
      return this.orders.cancel(id, req.principal!, req.get('user-agent') ?? '');
    });
  }
}
