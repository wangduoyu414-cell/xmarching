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
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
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
import { learningPaymentView } from '../../domain/courses/learning-payment';
import {
  CreatorProfileDto,
  CreatorProfilePatchDto,
  CreatorSettlementBuildDto,
  CreatorSettlementDto,
  CreatorSettlementPatchDto,
  MarketItemDto,
  MarketLicenseDto,
  RevenueShareRuleDto,
  RevenueShareRuleInputDto,
  RevenueShareRulePatchDto,
} from '../../domain/ecosystem/market.dto';
import {
  PlanDecisionDto,
  PlanFileDto,
  PlanListQueryDto,
  PlanPaymentDto,
  PlanVersionDto,
} from '../../domain/ecosystem/shared.dto';
import { OnlineRefundDto, PaymentViewDto } from '../../domain/payments/payment.dto';
@ApiTags('Creator market admin')
@AdminAudience()
@Controller('/api/admin/v1')
export class PlanMarketAdminController {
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
  @RequirePermissions('ecosystem_market:read')
  @ApiOperation({ operationId: 'PlanMarketAdminController_getMarketItems' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MarketItemDto, { page: true })
  async getMarketItems(@Req() req: HttpRequest, @Query() q: PlanListQueryDto) {
    return this.market.list(req.principal!, q, true);
  }
  @Get('market/items/:id')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_market:read')
  @ApiOperation({ operationId: 'PlanMarketAdminController_getMarketItemsId' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MarketItemDto)
  async getMarketItemsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.market.detail(req.principal!, id, true);
  }
  @Get('market/items/:id/files/:fileId')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_market:read')
  @ApiOperation({ operationId: 'PlanMarketAdminController_asset' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PlanFileDto)
  async asset(@Req() req: HttpRequest, @Param('id') id: string, @Param('fileId') fileId: string) {
    return this.market.asset(req.principal!, id, fileId);
  }
  @Post('market/items/:id/review')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_market:write')
  @ApiOperation({ operationId: 'PlanMarketAdminController_postMarketItemsIdReview' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MarketItemDto)
  async postMarketItemsIdReview(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanDecisionDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.market.review(req.principal!, id, input, auditActor(req)),
    );
  }
  @Get('creator-profiles')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_market:read')
  @ApiOperation({ operationId: 'PlanMarketAdminController_profiles' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CreatorProfileDto, { page: true })
  async profiles(@Req() req: HttpRequest, @Query() q: PlanListQueryDto) {
    return this.market.profiles(req.principal!, q);
  }
  @Patch('creator-profiles/:id')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_market:write')
  @ApiOperation({ operationId: 'PlanMarketAdminController_profilePatch' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CreatorProfileDto)
  async profilePatch(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: CreatorProfilePatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.market.profilePatch(req.principal!, id, input, auditActor(req)),
    );
  }
  @Get('market/licenses')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_market:read')
  @ApiOperation({ operationId: 'PlanMarketAdminController_licenses' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MarketLicenseDto, { page: true })
  async licenses(@Req() req: HttpRequest, @Query() q: PlanListQueryDto) {
    return this.orders.list(req.principal!, q);
  }
  @Get('market/licenses/:id')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_market:read')
  @ApiOperation({ operationId: 'PlanMarketAdminController_license' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MarketLicenseDto)
  async license(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.orders.get(req.principal!, id);
  }
  @Get('market/licenses/:id/payment')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_market:read')
  @ApiOperation({ operationId: 'PlanMarketAdminController_payment' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PaymentViewDto, { nullable: true })
  async payment(@Req() req: HttpRequest, @Param('id') id: string) {
    await this.orders.get(req.principal!, id);
    return this.payments.status('MARKET_ORDER', id);
  }
  @Post('market/licenses/:id/refund')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_market:write')
  @ApiOperation({ operationId: 'PlanMarketAdminController_refund' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PlanPaymentDto, { nullable: true })
  async refund(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: OnlineRefundDto) {
    return planWrite(this.idem, req, async () =>
      learningPaymentView(await this.payments.refund('MARKET_ORDER', id, input, auditActor(req))),
    );
  }
  @Get('revenue-share-rules')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_market:read')
  @ApiOperation({ operationId: 'PlanMarketAdminController_getRevenueShareRules' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(RevenueShareRuleDto, { page: true })
  async getRevenueShareRules(@Req() req: HttpRequest, @Query() q: PlanListQueryDto) {
    return this.royalties.rules(req.principal!, q);
  }
  @Get('revenue-share-rules/:id')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_market:read')
  @ApiOperation({ operationId: 'PlanMarketAdminController_getRevenueShareRulesId' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(RevenueShareRuleDto)
  async getRevenueShareRulesId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.royalties.rules(req.principal!, new PlanListQueryDto(), id);
  }
  @Post('revenue-share-rules')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_market:write')
  @ApiOperation({ operationId: 'PlanMarketAdminController_postRevenueShareRules' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(RevenueShareRuleDto)
  async postRevenueShareRules(@Req() req: HttpRequest, @Body() input: RevenueShareRuleInputDto) {
    return planWrite(this.idem, req, () =>
      this.royalties.saveRule(req.principal!, input, auditActor(req)),
    );
  }
  @Patch('revenue-share-rules/:id')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_market:write')
  @ApiOperation({ operationId: 'PlanMarketAdminController_patchRevenueShareRulesId' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(RevenueShareRuleDto)
  async patchRevenueShareRulesId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: RevenueShareRulePatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.royalties.saveRule(req.principal!, input, auditActor(req), id),
    );
  }
  @Get('creator-settlements')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_market:read')
  @ApiOperation({ operationId: 'PlanMarketAdminController_getCreatorSettlements' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CreatorSettlementDto, { page: true })
  async getCreatorSettlements(@Req() req: HttpRequest, @Query() q: PlanListQueryDto) {
    return this.royalties.list(req.principal!, q);
  }
  @Get('creator-settlements/:id')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_market:read')
  @ApiOperation({ operationId: 'PlanMarketAdminController_getCreatorSettlementsId' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CreatorSettlementDto)
  async getCreatorSettlementsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.royalties.list(req.principal!, new PlanListQueryDto(), id);
  }
  @Post('creator-settlements/build')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_market:write')
  @ApiOperation({ operationId: 'PlanMarketAdminController_build' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CreatorSettlementDto, { array: true })
  async build(@Req() req: HttpRequest, @Body() input: CreatorSettlementBuildDto) {
    return planWrite(this.idem, req, () =>
      this.royalties.build(req.principal!, input.period, auditActor(req)),
    );
  }
  @Patch('creator-settlements/:id')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_market:write')
  @ApiOperation({ operationId: 'PlanMarketAdminController_patch' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CreatorSettlementDto)
  async patch(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: CreatorSettlementPatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.royalties.patch(req.principal!, id, input, auditActor(req)),
    );
  }
  @Post('creator-settlements/:id/approve')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_market:write')
  @ApiOperation({ operationId: 'PlanMarketAdminController_postCreatorSettlementsIdApprove' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CreatorSettlementDto)
  async postCreatorSettlementsIdApprove(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanDecisionDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.royalties.approve(req.principal!, id, input, auditActor(req)),
    );
  }
  @Post('creator-settlements/:id/pay')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_market:write')
  @ApiOperation({ operationId: 'PlanMarketAdminController_pay' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CreatorSettlementDto)
  async pay(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: PlanVersionDto) {
    return planWrite(this.idem, req, () =>
      this.royalties.pay(req.principal!, id, input, auditActor(req)),
    );
  }
}
