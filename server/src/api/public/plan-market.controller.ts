import {
  Controller,
  Body,
  Query,
  Get,
  Post,
  Patch,
  HttpCode,
  Param,
  Req,
  Header,
  Res,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension, ApiResponse } from '@nestjs/swagger';
import { Response } from 'express';
import { Public } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import { Idempotency } from '../../common/redis-tools';
import { PlanMutation, planWrite } from '../../common/plan-mutation';
import { Market } from '../../domain/ecosystem/market';
import { MarketOrders } from '../../domain/ecosystem/market-orders';
import { MarketRoyalties } from '../../domain/ecosystem/market-royalties';
import { MarketDownload } from '../../domain/ecosystem/market-download';
import { Payments } from '../../domain/payments/payments';
import { Env } from '../../config/env';
import { learningPayInput, learningPaymentView } from '../../domain/courses/learning-payment';
import { sendAnnualFile } from '../../domain/ecosystem/annual-export';
import {
  CreatorProfileDto,
  CreatorProfileInputDto,
  CreatorSaleDto,
  CreatorSettlementDto,
  MarketConsentDto,
  MarketConsentInputDto,
  MarketItemDto,
  MarketItemInputDto,
  MarketItemPatchDto,
  MarketLicenseDto,
  MarketPurchaseInputDto,
} from '../../domain/ecosystem/market.dto';
import {
  PlanDecisionDto,
  PlanFileDto,
  PlanListQueryDto,
  PlanPayInputDto,
  PlanPaymentDto,
  PlanVersionDto,
} from '../../domain/ecosystem/shared.dto';
import { LessonTimelineDto } from '../../domain/ecosystem/learning.dto';
@ApiTags('Creator market')
@Controller('/api/v1')
export class PlanMarketPublicController {
  constructor(
    private readonly market: Market,
    private readonly orders: MarketOrders,
    private readonly royalties: MarketRoyalties,
    private readonly downloads: MarketDownload,
    private readonly payments: Payments,
    private readonly env: Env,
    private readonly idem: Idempotency,
  ) {}
  @Get('market/items')
  @Header('Cache-Control', 'no-store')
  @Public()
  @ApiOperation({ operationId: 'PlanMarketPublicController_getMarketItems' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MarketItemDto, { page: true })
  async getMarketItems(@Query() q: PlanListQueryDto) {
    return this.market.list(undefined, q);
  }
  @Get('market/items/:id')
  @Header('Cache-Control', 'no-store')
  @Public()
  @ApiOperation({ operationId: 'PlanMarketPublicController_getMarketItemsId' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MarketItemDto)
  async getMarketItemsId(@Param('id') id: string) {
    return this.market.detail(undefined, id);
  }
  @Get('market/items/:id/preview')
  @Header('Cache-Control', 'no-store')
  @Public()
  @ApiOperation({ operationId: 'PlanMarketPublicController_preview' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(LessonTimelineDto)
  async preview(@Param('id') id: string) {
    return this.market.preview(id);
  }
  @Get('studio/items')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanMarketPublicController_getStudioItems' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MarketItemDto, { page: true })
  async getStudioItems(@Req() req: HttpRequest, @Query() q: PlanListQueryDto) {
    return this.market.list(req.principal!, q, true);
  }
  @Get('studio/items/:id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanMarketPublicController_studioItem' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MarketItemDto)
  async studioItem(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.market.detail(req.principal!, id, true);
  }
  @Post('studio/items')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiOperation({ operationId: 'PlanMarketPublicController_postStudioItems' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MarketItemDto)
  async postStudioItems(@Req() req: HttpRequest, @Body() input: MarketItemInputDto) {
    await this.market.access.run(req.principal!, false, (tx) =>
      this.market.access.profile(tx, input.creatorId, req.principal!, true),
    );
    return planWrite(this.idem, req, () =>
      this.market.save(req.principal!, input, auditActor(req)),
    );
  }
  @Patch('studio/items/:id')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiOperation({ operationId: 'PlanMarketPublicController_patchStudioItemsId' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MarketItemDto)
  async patchStudioItemsId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: MarketItemPatchDto,
  ) {
    await this.market.authorizeItem(req.principal!, id);
    return planWrite(this.idem, req, () =>
      this.market.save(req.principal!, input, auditActor(req), id),
    );
  }
  @Post('studio/items/:id/submit')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiOperation({ operationId: 'PlanMarketPublicController_postStudioItemsIdSubmit' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MarketItemDto)
  async postStudioItemsIdSubmit(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanVersionDto,
  ) {
    await this.market.authorizeItem(req.principal!, id);
    return planWrite(this.idem, req, () =>
      this.market.submit(req.principal!, id, input, auditActor(req)),
    );
  }
  @Get('studio/items/:id/files/:fileId')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanMarketPublicController_asset' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PlanFileDto)
  async asset(@Req() req: HttpRequest, @Param('id') id: string, @Param('fileId') fileId: string) {
    return this.market.asset(req.principal!, id, fileId);
  }
  @Get('studio/creators')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanMarketPublicController_creators' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CreatorProfileDto, { page: true })
  async creators(@Req() req: HttpRequest, @Query() q: PlanListQueryDto) {
    return this.market.profiles(req.principal!, q);
  }
  @Post('studio/creators')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiOperation({ operationId: 'PlanMarketPublicController_creatorCreate' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CreatorProfileDto)
  async creatorCreate(@Req() req: HttpRequest, @Body() input: CreatorProfileInputDto) {
    return planWrite(this.idem, req, () =>
      this.market.profileCreate(req.principal!, input, auditActor(req)),
    );
  }
  @Get('studio/sales')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanMarketPublicController_getStudioSales' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CreatorSaleDto, { page: true })
  async getStudioSales(@Req() req: HttpRequest, @Query() q: PlanListQueryDto) {
    return this.orders.list(req.principal!, q, true);
  }
  @Get('studio/settlements')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanMarketPublicController_getStudioSettlements' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CreatorSettlementDto, { page: true })
  async getStudioSettlements(@Req() req: HttpRequest, @Query() q: PlanListQueryDto) {
    return this.royalties.list(req.principal!, q);
  }
  @Post('market/items/:id/purchase')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiOperation({ operationId: 'PlanMarketPublicController_postMarketItemsIdPurchase' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MarketLicenseDto)
  async postMarketItemsIdPurchase(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: MarketPurchaseInputDto,
  ) {
    await this.market.access.run(req.principal!, false, (tx) =>
      this.orders.quote(tx, req.principal!.id, id, input),
    );
    return planWrite(this.idem, req, () =>
      this.orders.purchase(req.principal!, id, input, auditActor(req)),
    );
  }
  @Get('me/licenses')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanMarketPublicController_licenses' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MarketLicenseDto, { page: true })
  async licenses(@Req() req: HttpRequest, @Query() q: PlanListQueryDto) {
    return this.orders.list(req.principal!, q);
  }
  @Get('licenses/:id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanMarketPublicController_license' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MarketLicenseDto)
  async license(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.orders.get(req.principal!, id);
  }
  @Get('licenses/:id/download')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanMarketPublicController_getLicensesIdDownload' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PlanFileDto)
  async getLicensesIdDownload(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.downloads.link(req.principal!, id);
  }
  @Post('licenses/:id/cancel')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiOperation({ operationId: 'PlanMarketPublicController_cancel' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MarketLicenseDto)
  async cancel(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: PlanVersionDto) {
    return planWrite(this.idem, req, () =>
      this.orders.cancel(req.principal!, id, input.version, auditActor(req)),
    );
  }
  @Post('licenses/:id/pay')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiOperation({ operationId: 'PlanMarketPublicController_pay' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PlanPaymentDto)
  async pay(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: PlanPayInputDto) {
    await this.market.access.run(req.principal!, false, (tx) =>
      this.orders.locked(tx, id, {
        type: 'USER',
        id: req.principal!.id,
        sessionId: req.principal!.sessionId,
      }),
    );
    return planWrite(this.idem, req, async () =>
      learningPaymentView(
        await this.payments.pay(
          'MARKET_ORDER',
          id,
          learningPayInput(
            {
              ...input,
              returnUrl:
                input.returnUrl ??
                new URL('/learn/market/licenses', this.env.get('WEB_ORIGIN')).href,
            },
            this.env,
          ),
          req,
        ),
      ),
    );
  }
  @Get('licenses/:id/payment')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanMarketPublicController_payment' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PlanPaymentDto, { nullable: true })
  async payment(@Req() req: HttpRequest, @Param('id') id: string) {
    return learningPaymentView(await this.payments.status('MARKET_ORDER', id, req.principal!.id));
  }
  @Post('market/items/:id/consent')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiOperation({ operationId: 'PlanMarketPublicController_requestConsent' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MarketConsentDto)
  async requestConsent(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: MarketConsentInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.orders.requestConsent(req.principal!, id, input, auditActor(req)),
    );
  }
  @Get('me/market-consents')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanMarketPublicController_consents' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MarketConsentDto, { page: true })
  async consents(@Req() req: HttpRequest, @Query() q: PlanListQueryDto) {
    return this.orders.consents(req.principal!, q);
  }
  @Post('market-consents/:id/decide')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiOperation({ operationId: 'PlanMarketPublicController_decideConsent' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MarketConsentDto)
  async decideConsent(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanDecisionDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.orders.decideConsent(req.principal!, id, input, auditActor(req)),
    );
  }
  @Get('licenses/:id/file')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanMarketPublicController_file' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiResponse({
    status: 200,
    content: { 'application/zip': { schema: { type: 'string', format: 'binary' } } },
  })
  async file(@Req() req: HttpRequest, @Param('id') id: string, @Res() res: Response) {
    const file = await this.downloads.file(req.principal!, id);
    sendAnnualFile(res, file.buffer, file.name, file.mime);
  }
}
