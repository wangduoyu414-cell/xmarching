import { Settlements } from '../../domain/ecosystem/settlements';
import { SettlementWorker } from '../../domain/ecosystem/settlement-worker';
import { Payments } from '../../domain/payments/payments';
import { OnlineRefundDto } from '../../domain/payments/payment.dto';
import { learningPaymentView } from '../../domain/courses/learning-payment';
import {
  PayoutAccountDto,
  PayoutAccountActionDto,
  DealDisputeDto,
} from '../../domain/ecosystem/settlements.dto';
import { PlanPaymentDto } from '../../domain/ecosystem/shared.dto';
import { ScopeAssigneeDto } from '../../domain/ecosystem/identity.dto';
import { Checklists } from '../../domain/ecosystem/checklists';
import {
  ChecklistQueryDto,
  SeasonChecklistDto,
  SeasonChecklistInputDto,
  ChecklistItemDto,
  ChecklistItemPatchDto,
} from '../../domain/ecosystem/matching.dto';
import {
  OpportunityInputDto,
  OpportunityPatchDto,
  OpportunityApplicationDto,
  ApplicationPatchDto,
} from '../../domain/ecosystem/matching.dto';
import { Opportunities } from '../../domain/ecosystem/opportunities';
import { OpportunityQueryDto } from '../../domain/ecosystem/matching.dto';
import { CommunityInteractions } from '../../domain/ecosystem/community-interactions';
import {
  CommunityCommentDto,
  CommunityCommentQueryDto,
} from '../../domain/ecosystem/community.dto';
import { Response } from 'express';
import { HttpRequest } from '../../common/http';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { Idempotency } from '../../common/redis-tools';
import { XLSX_MIME } from '../../common/exports';
import { Matching } from '../../domain/ecosystem/matching';
import { MatchingDeals } from '../../domain/ecosystem/matching-deals';
import { MatchingQueryDto, MatchingCloseDto } from '../../domain/ecosystem/matching.dto';
import { PlanVersionDto, PlanFileDto } from '../../domain/ecosystem/shared.dto';
import { planWrite, PlanMutation } from '../../common/plan-mutation';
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
  Res,
  Header,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension, ApiParam, ApiResponse } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import {
  MatchingRequestInputDto,
  MatchingRequestPatchDto,
  MatchingQuoteDto,
  MatchingQuoteInputDto,
  MatchingQuotePatchDto,
  DealDeliveryInputDto,
  DealReviewDto,
  ComparisonQueryDto,
  AwardQuoteInputDto,
  RfqTemplateInputDto,
  RfqTemplatePatchDto,
  RfqTemplateDto,
  MatchingRequestDto,
  MatchingDealDto,
  DealDecisionInputDto,
  MatchingSettlementDto,
  OpportunityDto,
  ChecklistTemplateInputDto,
  ChecklistTemplatePatchDto,
  ChecklistTemplateDto,
} from '../../domain/ecosystem/matching.dto';
import {
  PlanReasonDto,
  PlanDecisionDto,
  PlanListQueryDto,
} from '../../domain/ecosystem/shared.dto';

@ApiTags('Plan · matching · admin')
@AdminAudience()
@Controller('/api/admin/v1')
export class PlanMatchingAdminController {
  constructor(
    private readonly interactions: CommunityInteractions,
    private readonly matching: Matching,
    private readonly checklists: Checklists,
    private readonly opportunities: Opportunities,
    private readonly deals: MatchingDeals,
    private readonly settlements: Settlements,
    private readonly worker: SettlementWorker,
    private readonly payments: Payments,
    private readonly idem: Idempotency,
  ) {}
  @Get('checklist-templates')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_matching:read')
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_getChecklistTemplates',
    summary: 'GET /checklist-templates',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ChecklistTemplateDto, { page: true })
  getChecklistTemplates(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.checklists.templates(req.principal!, query);
  }

  @Post('checklist-templates')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_matching:write')
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_postChecklistTemplates',
    summary: 'POST /checklist-templates',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ChecklistTemplateDto)
  postChecklistTemplates(@Req() req: HttpRequest, @Body() input: ChecklistTemplateInputDto) {
    return planWrite(this.idem, req, () =>
      this.checklists.saveTemplate(req.principal!, input, auditActor(req)),
    );
  }

  @Get('deals')
  @RequirePermissions('ecosystem_matching:read')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanMatchingAdminController_getDeals', summary: 'GET /deals' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MatchingDealDto, { page: true })
  getDeals(@Req() req: HttpRequest, @Query() query: MatchingQueryDto) {
    return this.deals.deals(req.principal!, query);
  }
  @Get('opportunities')
  @RequirePermissions('ecosystem_matching:read')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_getOpportunities',
    summary: 'GET /opportunities',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(OpportunityDto, { page: true })
  getOpportunities(@Req() req: HttpRequest, @Query() query: OpportunityQueryDto) {
    return this.opportunities.list(req.principal, query);
  }

  @Get('requests')
  @RequirePermissions('ecosystem_matching:read')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_getRequests',
    summary: 'GET /requests',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MatchingRequestDto, { page: true })
  getRequests(@Req() req: HttpRequest, @Query() query: MatchingQueryDto) {
    return this.matching.requests(req.principal!, query);
  }
  @Get('rfq-templates')
  @RequirePermissions('ecosystem_matching:read')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_getRfqTemplates',
    summary: 'GET /rfq-templates',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(RfqTemplateDto, { page: true })
  getRfqTemplates(@Req() req: HttpRequest, @Query() query: MatchingQueryDto) {
    return this.matching.templates(req.principal!, query);
  }
  @Post('rfq-templates')
  @RequirePermissions('ecosystem_matching:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_postRfqTemplates',
    summary: 'POST /rfq-templates',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(RfqTemplateDto)
  postRfqTemplates(@Req() req: HttpRequest, @Body() input: RfqTemplateInputDto) {
    return planWrite(this.idem, req, () =>
      this.matching.saveTemplate(req.principal!, input, auditActor(req)),
    );
  }
  @Get('settlements')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_matching:read')
  @ApiOperation({ operationId: 'PlanMatchingAdminController_getSettlements' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MatchingSettlementDto, { page: true })
  getSettlements(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.settlements.list(req.principal!, query);
  }

  @Get('checklist-templates/:id')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_matching:read')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_getChecklistTemplatesId',
    summary: 'GET /checklist-templates/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ChecklistTemplateDto)
  getChecklistTemplatesId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.checklists.templates(req.principal!, new PlanListQueryDto(), id);
  }

  @Patch('checklist-templates/:id')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_matching:write')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_patchChecklistTemplatesId',
    summary: 'PATCH /checklist-templates/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ChecklistTemplateDto)
  patchChecklistTemplatesId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: ChecklistTemplatePatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.checklists.saveTemplate(req.principal!, input, auditActor(req), id),
    );
  }

  @Get('deals/:id')
  @RequirePermissions('ecosystem_matching:read')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_getDealsId',
    summary: 'GET /deals/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MatchingDealDto)
  getDealsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.deals.deals(req.principal!, new MatchingQueryDto(), id);
  }
  @Get('opportunities/:id')
  @RequirePermissions('ecosystem_matching:read')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_getOpportunitiesId',
    summary: 'GET /opportunities/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OpportunityDto)
  getOpportunitiesId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.opportunities.get(req.principal, id);
  }

  @Get('requests/:id')
  @RequirePermissions('ecosystem_matching:read')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_getRequestsId',
    summary: 'GET /requests/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MatchingRequestDto)
  getRequestsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.matching.requests(req.principal!, new MatchingQueryDto(), id);
  }
  @Get('rfq-templates/:id')
  @RequirePermissions('ecosystem_matching:read')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_getRfqTemplatesId',
    summary: 'GET /rfq-templates/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(RfqTemplateDto)
  getRfqTemplatesId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.matching.templates(req.principal!, new MatchingQueryDto(), id);
  }
  @Patch('rfq-templates/:id')
  @RequirePermissions('ecosystem_matching:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_patchRfqTemplatesId',
    summary: 'PATCH /rfq-templates/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(RfqTemplateDto)
  patchRfqTemplatesId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: RfqTemplatePatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.matching.saveTemplate(req.principal!, input, auditActor(req), id),
    );
  }
  @Get('settlements/:id')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_matching:read')
  @ApiOperation({ operationId: 'PlanMatchingAdminController_getSettlementsId' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MatchingSettlementDto)
  getSettlementsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.settlements.list(req.principal!, new PlanListQueryDto(), id);
  }
  @Post('deals/:id/resolve-dispute')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_matching:write')
  @ApiOperation({ operationId: 'PlanMatchingAdminController_postDealsIdResolveDispute' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MatchingDealDto)
  async postDealsIdResolveDispute(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: DealDecisionInputDto,
  ) {
    await planWrite(this.idem, req, async () => {
      const row = await this.settlements.resolution(req.principal!, id, input, auditActor(req));
      if (row.status === 'REFUNDING') await this.worker.refund(id, auditActor(req));
      return row;
    });
    return this.deals.deals(req.principal!, new MatchingQueryDto(), id);
  }

  @Post('opportunities/:id/review')
  @RequirePermissions('ecosystem_matching:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_postOpportunitiesIdReview',
    summary: 'POST /opportunities/:id/review',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OpportunityDto)
  postOpportunitiesIdReview(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanDecisionDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.opportunities.review(req.principal!, id, input, auditActor(req)),
    );
  }

  @Post('settlements/:id/retry')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_matching:write')
  @ApiOperation({ operationId: 'PlanMatchingAdminController_postSettlementsIdRetry' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MatchingSettlementDto)
  postSettlementsIdRetry(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanReasonDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.settlements.retry(req.principal!, id, input.reason, auditActor(req)),
    );
  }

  @Get('quotes')
  @RequirePermissions('ecosystem_matching:read')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanMatchingAdminController_getQuotes', summary: 'GET /quotes' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MatchingQuoteDto, { page: true })
  getQuotes(@Req() req: HttpRequest, @Query() query: MatchingQueryDto) {
    return this.matching.quotes(req.principal!, query);
  }

  @Get('reviews')
  @RequirePermissions('ecosystem_matching:read')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanMatchingAdminController_getReviews', summary: 'GET /reviews' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(DealReviewDto, { page: true })
  getReviews(@Req() req: HttpRequest, @Query() query: MatchingQueryDto) {
    return this.deals.reviews(req.principal!, query);
  }

  @Get('reviews/:id')
  @RequirePermissions('ecosystem_matching:read')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_getReviewsId',
    summary: 'GET /reviews/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(DealReviewDto)
  getReviewsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.deals.reviews(req.principal!, new MatchingQueryDto(), id);
  }

  @Post('requests')
  @RequirePermissions('ecosystem_matching:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_postRequests',
    summary: 'POST /requests',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MatchingRequestDto)
  postRequests(@Req() req: HttpRequest, @Body() input: MatchingRequestInputDto) {
    return planWrite(this.idem, req, () =>
      this.matching.saveRequest(req.principal!, input, auditActor(req)),
    );
  }

  @Patch('requests/:id')
  @RequirePermissions('ecosystem_matching:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_patchRequestsId',
    summary: 'PATCH /requests/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MatchingRequestDto)
  patchRequestsId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: MatchingRequestPatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.matching.saveRequest(req.principal!, input, auditActor(req), id),
    );
  }

  @Post('requests/:id/quotes')
  @RequirePermissions('ecosystem_matching:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_postRequestsIdQuotes',
    summary: 'POST /requests/:id/quotes',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MatchingQuoteDto)
  postRequestsIdQuotes(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: MatchingQuoteInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.matching.saveQuote(req.principal!, input, auditActor(req), id),
    );
  }

  @Patch('quotes/:id')
  @RequirePermissions('ecosystem_matching:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_patchQuotesId',
    summary: 'PATCH /quotes/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MatchingQuoteDto)
  patchQuotesId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: MatchingQuotePatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.matching.saveQuote(req.principal!, input, auditActor(req), undefined, id),
    );
  }

  @Post('requests/:id/award')
  @RequirePermissions('ecosystem_matching:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_postRequestsIdAward',
    summary: 'POST /requests/:id/award',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MatchingDealDto)
  postRequestsIdAward(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: AwardQuoteInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.deals.award(req.principal!, id, input, auditActor(req)),
    );
  }

  @Get('requests/:id/quotes')
  @RequirePermissions('ecosystem_matching:read')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_getRequestsIdQuotes',
    summary: 'GET /requests/:id/quotes',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MatchingQuoteDto, { page: true })
  getRequestsIdQuotes(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Query() query: MatchingQueryDto,
  ) {
    return this.matching.quotes(req.principal!, query, id);
  }

  @Get('quotes/:id')
  @RequirePermissions('ecosystem_matching:read')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_getQuotesId',
    summary: 'GET /quotes/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MatchingQuoteDto)
  getQuotesId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.matching.quotes(req.principal!, new MatchingQueryDto(), undefined, id);
  }

  @Get('requests/:id/comparison')
  @RequirePermissions('ecosystem_matching:read')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_getRequestsIdComparison',
    summary: 'GET /requests/:id/comparison',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiResponse({
    status: 200,
    content: {
      [XLSX_MIME]: { schema: { type: 'string', format: 'binary' } },
      'application/pdf': { schema: { type: 'string', format: 'binary' } },
    },
  })
  async getRequestsIdComparison(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Query() query: ComparisonQueryDto,
    @Res() res: Response,
  ) {
    const data = await this.matching.comparison(req.principal!, id, query.format);
    res.type(query.format === 'pdf' ? 'application/pdf' : XLSX_MIME);
    res.setHeader('Content-Disposition', `attachment; filename="comparison-${id}.${query.format}"`);
    res.send(data);
  }

  @Post('requests/:id/publish')
  @RequirePermissions('ecosystem_matching:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_postRequestsIdPublish',
    summary: 'POST /requests/:id/publish',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MatchingRequestDto)
  postRequestsIdPublish(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanVersionDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.matching.requestAction(req.principal!, id, input.version, 'publish', auditActor(req)),
    );
  }

  @Post('requests/:id/close')
  @RequirePermissions('ecosystem_matching:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_postRequestsIdClose',
    summary: 'POST /requests/:id/close',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MatchingRequestDto)
  postRequestsIdClose(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: MatchingCloseDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.matching.requestAction(
        req.principal!,
        id,
        input.version,
        'close',
        auditActor(req),
        input.reason,
      ),
    );
  }

  @Post('requests/:id/cancel')
  @RequirePermissions('ecosystem_matching:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_postRequestsIdCancel',
    summary: 'POST /requests/:id/cancel',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MatchingRequestDto)
  postRequestsIdCancel(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: MatchingCloseDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.matching.requestAction(
        req.principal!,
        id,
        input.version,
        'cancel',
        auditActor(req),
        input.reason,
      ),
    );
  }

  @Post('quotes/:id/withdraw')
  @RequirePermissions('ecosystem_matching:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_postQuotesIdWithdraw',
    summary: 'POST /quotes/:id/withdraw',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MatchingQuoteDto)
  postQuotesIdWithdraw(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanVersionDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.matching.quoteAction(req.principal!, id, input.version, true, auditActor(req)),
    );
  }

  @Post('quotes/:id/shortlist')
  @RequirePermissions('ecosystem_matching:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_postQuotesIdShortlist',
    summary: 'POST /quotes/:id/shortlist',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MatchingQuoteDto)
  postQuotesIdShortlist(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanVersionDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.matching.quoteAction(req.principal!, id, input.version, false, auditActor(req)),
    );
  }

  @Post('deals/:id/deliver')
  @RequirePermissions('ecosystem_matching:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_postDealsIdDeliver',
    summary: 'POST /deals/:id/deliver',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MatchingDealDto)
  postDealsIdDeliver(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: DealDeliveryInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.deals.deliver(req.principal!, id, input, auditActor(req)),
    );
  }

  @Post('deals/:id/cancel')
  @RequirePermissions('ecosystem_matching:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_postDealsIdCancel',
    summary: 'POST /deals/:id/cancel',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MatchingDealDto)
  postDealsIdCancel(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: MatchingCloseDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.deals.cancel(req.principal!, id, input.version, input.reason, auditActor(req)),
    );
  }

  @Get('requests/:id/files/:fileId')
  @RequirePermissions('ecosystem_matching:read')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiParam({ name: 'fileId', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_getRequestFile',
    summary: 'GET /requests/:id/files/:fileId',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PlanFileDto)
  getRequestFile(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Param('fileId') fileId: string,
  ) {
    return this.matching.file(req.principal!, 'request', id, fileId);
  }

  @Get('quotes/:id/files/:fileId')
  @RequirePermissions('ecosystem_matching:read')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiParam({ name: 'fileId', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_getQuoteFile',
    summary: 'GET /quotes/:id/files/:fileId',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PlanFileDto)
  getQuoteFile(@Req() req: HttpRequest, @Param('id') id: string, @Param('fileId') fileId: string) {
    return this.matching.file(req.principal!, 'quote', id, fileId);
  }

  @Get('deals/:id/files/:fileId')
  @RequirePermissions('ecosystem_matching:read')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiParam({ name: 'fileId', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_getDealFile',
    summary: 'GET /deals/:id/files/:fileId',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PlanFileDto)
  getDealFile(@Req() req: HttpRequest, @Param('id') id: string, @Param('fileId') fileId: string) {
    return this.matching.file(req.principal!, 'deal', id, fileId);
  }

  @Get('quotes/:id/comments')
  @RequirePermissions('ecosystem_matching:read')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_getQuoteComments',
    summary: '报价私密沟通记录',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CommunityCommentDto, { page: true })
  getQuoteComments(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Query() query: CommunityCommentQueryDto,
  ) {
    return this.interactions.comments(req.principal, {
      ...query,
      targetType: 'QUOTE',
      targetId: id,
    });
  }
  @Post('opportunities')
  @RequirePermissions('ecosystem_matching:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_postOpportunities',
    summary: 'POST /opportunities',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(OpportunityDto)
  postOpportunities(@Req() req: HttpRequest, @Body() input: OpportunityInputDto) {
    return planWrite(this.idem, req, () =>
      this.opportunities.save(req.principal!, input, auditActor(req)),
    );
  }
  @Patch('opportunities/:id')
  @RequirePermissions('ecosystem_matching:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_patchOpportunitiesId',
    summary: 'PATCH /opportunities/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OpportunityDto)
  patchOpportunitiesId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: OpportunityPatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.opportunities.save(req.principal!, input, auditActor(req), id),
    );
  }
  @Post('opportunities/:id/close')
  @RequirePermissions('ecosystem_matching:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_postOpportunitiesIdClose',
    summary: 'POST /opportunities/:id/close',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OpportunityDto)
  postOpportunitiesIdClose(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: MatchingCloseDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.opportunities.close(req.principal!, id, input.version, input.reason, auditActor(req)),
    );
  }
  @Get('applications/:id')
  @RequirePermissions('ecosystem_matching:read')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_getApplicationsId',
    summary: 'GET /applications/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OpportunityApplicationDto)
  getApplicationsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.opportunities.getApplication(req.principal!, id);
  }
  @Patch('applications/:id')
  @RequirePermissions('ecosystem_matching:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_patchApplicationsId',
    summary: 'PATCH /applications/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OpportunityApplicationDto)
  patchApplicationsId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: ApplicationPatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.opportunities.changeApplication(req.principal!, id, input, auditActor(req)),
    );
  }
  @Get('applications/:id/files/:fileId')
  @RequirePermissions('ecosystem_matching:read')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_getApplicationsIdFilesFileId',
    summary: 'GET /applications/:id/files/:fileId',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiParam({ name: 'fileId', type: String })
  @ApiDataResponse(PlanFileDto)
  getApplicationsIdFilesFileId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Param('fileId') fileId: string,
  ) {
    return this.opportunities.file(req.principal!, id, fileId);
  }
  @Get('applications')
  @RequirePermissions('ecosystem_matching:read')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_getApplications',
    summary: 'GET /applications',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(OpportunityApplicationDto, { page: true })
  getApplications(@Req() req: HttpRequest, @Query() query: OpportunityQueryDto) {
    return this.opportunities.applications(req.principal!, query, query.opportunityId);
  }
  @Get('season-checklists')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_matching:read')
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_getSeasonChecklists',
    summary: 'GET /season-checklists',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(SeasonChecklistDto, { page: true })
  getSeasonChecklists(@Req() req: HttpRequest, @Query() query: ChecklistQueryDto) {
    return this.checklists.list(req.principal!, query);
  }
  @Get('season-checklists/:id')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_matching:read')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_getSeasonChecklistsId',
    summary: 'GET /season-checklists/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(SeasonChecklistDto)
  getSeasonChecklistsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.checklists.get(req.principal!, id);
  }
  @Post('teams/:id/checklists')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_matching:write')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_postTeamsIdChecklists',
    summary: 'POST /teams/:id/checklists',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(SeasonChecklistDto)
  postTeamsIdChecklists(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: SeasonChecklistInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.checklists.create(req.principal!, id, input, auditActor(req)),
    );
  }
  @Patch('checklist-items/:id')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_matching:write')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_patchChecklistItemsId',
    summary: 'PATCH /checklist-items/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ChecklistItemDto)
  patchChecklistItemsId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: ChecklistItemPatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.checklists.updateItem(req.principal!, id, input, auditActor(req)),
    );
  }

  @Get('checklist-items')
  @RequirePermissions('ecosystem_matching:read')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_getChecklistItems',
    summary: 'GET /checklist-items',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ChecklistItemDto, { page: true })
  getChecklistItems(@Req() req: HttpRequest, @Query() query: ChecklistQueryDto) {
    return this.checklists.items(req.principal!, query);
  }
  @Get('checklist-items/:id')
  @RequirePermissions('ecosystem_matching:read')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_getChecklistItemsId',
    summary: 'GET /checklist-items/{id}',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ChecklistItemDto)
  getChecklistItemsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.checklists.items(req.principal!, new ChecklistQueryDto(), id);
  }
  @Get('checklist-assignees')
  @RequirePermissions('ecosystem_matching:read')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_getChecklistAssignees',
    summary: 'Current checklist team members',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ScopeAssigneeDto, { page: true })
  getChecklistAssignees(@Req() req: HttpRequest, @Query() query: ChecklistQueryDto) {
    return this.checklists.assignees(req.principal!, query);
  }
  @Get('payout-accounts')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_matching:read')
  @ApiOperation({ operationId: 'PlanMatchingAdminController_payoutAccounts' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PayoutAccountDto, { page: true })
  payoutAccounts(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.settlements.accounts(req.principal!, query);
  }
  @Get('payout-accounts/:id')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_matching:read')
  @ApiOperation({ operationId: 'PlanMatchingAdminController_payoutAccount' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PayoutAccountDto)
  payoutAccount(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.settlements.accounts(req.principal!, new PlanListQueryDto(), id);
  }
  @Post('orgs/:id/payout-account')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_matching:write')
  @ApiOperation({ operationId: 'PlanMatchingAdminController_applyPayoutAccount' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PayoutAccountDto)
  applyPayoutAccount(@Req() req: HttpRequest, @Param('id') id: string) {
    return planWrite(this.idem, req, () =>
      this.settlements.applyAccount(req.principal!, id, auditActor(req)),
    );
  }
  @Post('payout-accounts/:id/action')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_matching:write')
  @ApiOperation({ operationId: 'PlanMatchingAdminController_payoutAction' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PayoutAccountDto)
  payoutAction(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PayoutAccountActionDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.settlements.accountAction(req.principal!, id, input, auditActor(req)),
    );
  }
  @Get('deals/:id/payment')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_matching:read')
  @ApiOperation({ operationId: 'PlanMatchingAdminController_payment' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PlanPaymentDto, { nullable: true })
  async payment(@Req() req: HttpRequest, @Param('id') id: string) {
    await this.deals.deals(req.principal!, new MatchingQueryDto(), id);
    return learningPaymentView(await this.payments.status('MATCHING_DEAL', id));
  }
  @Get('deals/:id/dispute')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_matching:read')
  @ApiOperation({ operationId: 'PlanMatchingAdminController_dispute' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(DealDisputeDto)
  dispute(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.settlements.disputeDetail(req.principal!, id);
  }
  @Post('deals/:id/payments/refund')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_matching:write')
  @ApiOperation({ operationId: 'PlanMatchingAdminController_refund' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PlanPaymentDto)
  async refund(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: OnlineRefundDto) {
    await this.settlements.authorizeRefund(req.principal!, id, input.paymentId);
    return planWrite(this.idem, req, async () =>
      learningPaymentView(await this.payments.refund('MATCHING_DEAL', id, input, auditActor(req))),
    );
  }
}
