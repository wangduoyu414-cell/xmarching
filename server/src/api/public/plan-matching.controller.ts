import { Settlements } from '../../domain/ecosystem/settlements';
import { Payments } from '../../domain/payments/payments';
import { Env } from '../../config/env';
import { learningPayInput, learningPaymentView } from '../../domain/courses/learning-payment';
import {
  PayoutAccountDto,
  DealDisputeDto,
  DealDisputeInputDto,
} from '../../domain/ecosystem/settlements.dto';
import { MatchingSettlementDto } from '../../domain/ecosystem/matching.dto';
import { PlanListQueryDto } from '../../domain/ecosystem/shared.dto';
import { Checklists } from '../../domain/ecosystem/checklists';
import { ChecklistQueryDto } from '../../domain/ecosystem/matching.dto';
import { ResumeItemDto } from '../../domain/ecosystem/graph.dto';
import { Opportunities } from '../../domain/ecosystem/opportunities';
import {
  OpportunityQueryDto,
  OpportunityResumeInputDto,
} from '../../domain/ecosystem/matching.dto';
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
import { Public } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import {
  RfqTemplateDto,
  MatchingRequestInputDto,
  MatchingRequestPatchDto,
  MatchingRequestDto,
  MatchingQuoteInputDto,
  MatchingQuotePatchDto,
  MatchingQuoteDto,
  AwardQuoteInputDto,
  MatchingDealDto,
  DealDeliveryInputDto,
  ComparisonQueryDto,
  DealReviewInputDto,
  DealReviewDto,
  ReviewReplyInputDto,
  OpportunityInputDto,
  OpportunityPatchDto,
  OpportunityDto,
  OpportunityApplicationInputDto,
  OpportunityApplicationDto,
  ApplicationPatchDto,
  SeasonChecklistInputDto,
  ChecklistItemPatchDto,
  ChecklistItemDto,
  SeasonChecklistDto,
} from '../../domain/ecosystem/matching.dto';
import { PlanPayInputDto, PlanPaymentDto } from '../../domain/ecosystem/shared.dto';

@ApiTags('Plan · matching · public')
@Controller('/api/v1')
export class PlanMatchingPublicController {
  constructor(
    private readonly matching: Matching,
    private readonly checklists: Checklists,
    private readonly opportunities: Opportunities,
    private readonly deals: MatchingDeals,
    private readonly settlements: Settlements,
    private readonly payments: Payments,
    private readonly env: Env,
    private readonly idem: Idempotency,
  ) {}
  @Get('opportunities')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_getOpportunities',
    summary: 'GET /opportunities',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(OpportunityDto, { page: true })
  getOpportunities(@Req() req: HttpRequest, @Query() query: OpportunityQueryDto) {
    return this.opportunities.list(req.principal, query);
  }

  @Post('opportunities')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_postOpportunities',
    summary: 'POST /opportunities',
    description:
      'Authorized managers of an unpublished team receive 403 POLICY_DENIED with details.reason=TEAM_NOT_PUBLISHED.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(OpportunityDto)
  postOpportunities(@Req() req: HttpRequest, @Body() input: OpportunityInputDto) {
    return planWrite(this.idem, req, () =>
      this.opportunities.save(req.principal!, input, auditActor(req)),
    );
  }

  @Post('requests')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_postRequests',
    summary: 'POST /requests',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MatchingRequestDto)
  postRequests(@Req() req: HttpRequest, @Body() input: MatchingRequestInputDto) {
    return planWrite(this.idem, req, () =>
      this.matching.saveRequest(req.principal!, input, auditActor(req)),
    );
  }
  @Get('rfq-templates')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_getRfqTemplates',
    summary: 'GET /rfq-templates',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(RfqTemplateDto, { page: true })
  getRfqTemplates(@Req() req: HttpRequest, @Query() query: MatchingQueryDto) {
    return this.matching.templates(req.principal, query);
  }
  @Get('me/applications')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_getMeApplications',
    summary: 'GET /me/applications',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(OpportunityApplicationDto, { page: true })
  getMeApplications(@Req() req: HttpRequest, @Query() query: OpportunityQueryDto) {
    return this.opportunities.applications(req.principal!, query);
  }

  @Patch('applications/:id')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_patchApplicationsId',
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

  @Patch('checklist-items/:id')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_patchChecklistItemsId',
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

  @Get('deals/:id')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_getDealsId',
    summary: 'GET /deals/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MatchingDealDto)
  getDealsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.deals.deals(req.principal!, new MatchingQueryDto(), id);
  }
  @Get('opportunities/:id')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_getOpportunitiesId',
    summary: 'GET /opportunities/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OpportunityDto)
  getOpportunitiesId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Query() query: OpportunityQueryDto,
  ) {
    return this.opportunities.get(req.principal, id, query.lang);
  }

  @Patch('opportunities/:id')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_patchOpportunitiesId',
    summary: 'PATCH /opportunities/:id',
    description:
      'Authorized managers of an unpublished team receive 403 POLICY_DENIED with details.reason=TEAM_NOT_PUBLISHED.',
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

  @Patch('quotes/:id')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_patchQuotesId',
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
  @Get('requests/:id')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_getRequestsId',
    summary: 'GET /requests/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MatchingRequestDto)
  getRequestsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.matching.requests(req.principal!, new MatchingQueryDto(), id);
  }
  @Patch('requests/:id')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_patchRequestsId',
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
  @Post('deals/:id/confirm')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_postDealsIdConfirm',
    summary: 'POST /deals/:id/confirm',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MatchingDealDto)
  postDealsIdConfirm(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanVersionDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.deals.confirm(req.principal!, id, input.version, auditActor(req)),
    );
  }
  @Post('deals/:id/deliver')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_postDealsIdDeliver',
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
  @Post('deals/:id/dispute')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanMatchingPublicController_postDealsIdDispute' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MatchingDealDto)
  async postDealsIdDispute(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: DealDisputeInputDto,
  ) {
    await planWrite(this.idem, req, () =>
      this.settlements.dispute(req.principal!, id, input.version, input.reason, auditActor(req)),
    );
    return this.deals.deals(req.principal!, new MatchingQueryDto(), id);
  }
  @Post('deals/:id/pay')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanMatchingPublicController_postDealsIdPay' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PlanPaymentDto)
  async postDealsIdPay(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanPayInputDto,
  ) {
    await this.settlements.run(req.principal!, false, (tx) =>
      this.settlements.resolve(tx, id, req.principal!.id),
    );
    return planWrite(this.idem, req, async () =>
      learningPaymentView(
        await this.payments.pay('MATCHING_DEAL', id, learningPayInput(input, this.env), req),
      ),
    );
  }
  @Get('deals/:id/payment')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanMatchingPublicController_payment' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PlanPaymentDto, { nullable: true })
  async payment(@Req() req: HttpRequest, @Param('id') id: string) {
    return learningPaymentView(await this.payments.status('MATCHING_DEAL', id, req.principal!.id));
  }
  @Get('deals/:id/dispute')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanMatchingPublicController_dispute' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(DealDisputeDto)
  dispute(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.settlements.disputeDetail(req.principal!, id);
  }
  @Get('deals/:id/settlement')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanMatchingPublicController_settlement' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MatchingSettlementDto)
  settlement(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.settlements.list(req.principal!, new PlanListQueryDto(), undefined, id);
  }
  @Get('orgs/:id/payout-account')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanMatchingPublicController_payoutAccount' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PayoutAccountDto)
  payoutAccount(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.settlements.accounts(req.principal!, new PlanListQueryDto(), id);
  }
  @Post('orgs/:id/payout-account')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanMatchingPublicController_applyPayoutAccount' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PayoutAccountDto)
  async applyPayoutAccount(@Req() req: HttpRequest, @Param('id') id: string) {
    await planWrite(this.idem, req, () =>
      this.settlements.applyAccount(req.principal!, id, auditActor(req)),
    );
    return this.settlements.accounts(req.principal!, new PlanListQueryDto(), id);
  }

  @Post('deals/:id/reviews')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_postDealsIdReviews',
    summary: 'POST /deals/:id/reviews',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(DealReviewDto)
  postDealsIdReviews(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: DealReviewInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.deals.review(req.principal!, id, input, auditActor(req)),
    );
  }
  @Get('opportunities/:id/applications')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_getOpportunitiesIdApplications',
    summary: 'GET /opportunities/:id/applications',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OpportunityApplicationDto, { page: true })
  getOpportunitiesIdApplications(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Query() query: OpportunityQueryDto,
  ) {
    return this.opportunities.applications(req.principal!, query, id);
  }

  @Post('opportunities/:id/applications')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_postOpportunitiesIdApplications',
    summary: 'POST /opportunities/:id/applications',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OpportunityApplicationDto)
  postOpportunitiesIdApplications(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: OpportunityApplicationInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.opportunities.apply(req.principal!, id, input, auditActor(req)),
    );
  }

  @Get('org-center/:orgId/requests')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'orgId', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_getOrgCenterOrgidRequests',
    summary: 'GET /org-center/:orgId/requests',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MatchingRequestDto, { page: true })
  getOrgCenterOrgidRequests(
    @Req() req: HttpRequest,
    @Param('orgId') orgId: string,
    @Query() query: MatchingQueryDto,
  ) {
    return this.matching.requests(req.principal!, { ...query, orgId });
  }
  @Post('quotes/:id/withdraw')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_postQuotesIdWithdraw',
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
  @Post('requests/:id/award')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_postRequestsIdAward',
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
  @Post('requests/:id/cancel')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_postRequestsIdCancel',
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
  @Post('requests/:id/close')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_postRequestsIdClose',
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
  @Get('requests/:id/comparison')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_getRequestsIdComparison',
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
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_postRequestsIdPublish',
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
  @Get('requests/:id/quotes')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_getRequestsIdQuotes',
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
  @Post('requests/:id/quotes')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_postRequestsIdQuotes',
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
  @Post('reviews/:id/reply')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_postReviewsIdReply',
    summary: 'POST /reviews/:id/reply',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(DealReviewDto)
  postReviewsIdReply(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: ReviewReplyInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.deals.reply(req.principal!, id, input.text, auditActor(req)),
    );
  }
  @Post('teams/:id/checklists')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_postTeamsIdChecklists',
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

  @Get('teams/:id/checklists/:checklistId')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiParam({ name: 'checklistId', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_getTeamsIdChecklistsChecklistid',
    summary: 'GET /teams/:id/checklists/:checklistId',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(SeasonChecklistDto)
  getTeamsIdChecklistsChecklistid(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Param('checklistId') checklistId: string,
  ) {
    return this.checklists.get(req.principal!, checklistId, id);
  }

  @Get('me/quotes')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_getMeQuotes',
    summary: 'GET /me/quotes',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MatchingQuoteDto, { page: true })
  getMeQuotes(@Req() req: HttpRequest, @Query() query: MatchingQueryDto) {
    return this.matching.quotes(req.principal!, query);
  }

  @Get('me/deals')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_getMeDeals',
    summary: 'GET /me/deals',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MatchingDealDto, { page: true })
  getMeDeals(@Req() req: HttpRequest, @Query() query: MatchingQueryDto) {
    return this.deals.deals(req.principal!, query);
  }

  @Get('org-center/:orgId/quotes')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'orgId', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_getOrgCenterQuotes',
    summary: 'GET /org-center/:orgId/quotes',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MatchingQuoteDto, { page: true })
  getOrgCenterQuotes(
    @Req() req: HttpRequest,
    @Param('orgId') orgId: string,
    @Query() query: MatchingQueryDto,
  ) {
    return this.matching.quotes(req.principal!, { ...query, orgId });
  }

  @Get('org-center/:orgId/deals')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'orgId', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_getOrgCenterDeals',
    summary: 'GET /org-center/:orgId/deals',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MatchingDealDto, { page: true })
  getOrgCenterDeals(
    @Req() req: HttpRequest,
    @Param('orgId') orgId: string,
    @Query() query: MatchingQueryDto,
  ) {
    return this.deals.deals(req.principal!, { ...query, orgId });
  }

  @Get('reviews')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanMatchingPublicController_getReviews', summary: 'GET /reviews' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(DealReviewDto, { page: true })
  getReviews(@Req() req: HttpRequest, @Query() query: MatchingQueryDto) {
    return this.deals.reviews(req.principal, query);
  }

  @Get('reviews/:id')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_getReviewsId',
    summary: 'GET /reviews/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(DealReviewDto)
  getReviewsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.deals.reviews(req.principal, new MatchingQueryDto(), id);
  }

  @Get('deals/:id/reviews')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_getDealReviews',
    summary: 'GET /deals/:id/reviews',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(DealReviewDto, { page: true })
  getDealReviews(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Query() query: MatchingQueryDto,
  ) {
    return this.deals.reviews(req.principal!, query, undefined, id);
  }

  @Get('requests')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_getRequests',
    summary: 'GET /requests',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MatchingRequestDto, { page: true })
  getRequests(@Req() req: HttpRequest, @Query() query: MatchingQueryDto) {
    return this.matching.requests(req.principal!, query);
  }

  @Get('quotes/:id')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_getQuotesId',
    summary: 'GET /quotes/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MatchingQuoteDto)
  getQuotesId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.matching.quotes(req.principal!, new MatchingQueryDto(), undefined, id);
  }

  @Post('quotes/:id/shortlist')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_postQuotesIdShortlist',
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

  @Post('deals/:id/cancel')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_postDealsIdCancel',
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
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiParam({ name: 'fileId', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_getRequestFile',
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
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiParam({ name: 'fileId', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_getQuoteFile',
    summary: 'GET /quotes/:id/files/:fileId',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PlanFileDto)
  getQuoteFile(@Req() req: HttpRequest, @Param('id') id: string, @Param('fileId') fileId: string) {
    return this.matching.file(req.principal!, 'quote', id, fileId);
  }

  @Get('deals/:id/files/:fileId')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiParam({ name: 'fileId', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_getDealFile',
    summary: 'GET /deals/:id/files/:fileId',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PlanFileDto)
  getDealFile(@Req() req: HttpRequest, @Param('id') id: string, @Param('fileId') fileId: string) {
    return this.matching.file(req.principal!, 'deal', id, fileId);
  }
  @Post('opportunities/:id/close')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_postOpportunitiesIdClose',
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
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_getApplicationsId',
    summary: 'GET /applications/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OpportunityApplicationDto)
  getApplicationsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.opportunities.getApplication(req.principal!, id);
  }
  @Get('applications/:id/files/:fileId')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_getApplicationsIdFilesFileId',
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
  @Get('me/opportunities')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_getMeOpportunities',
    summary: 'GET /me/opportunities',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(OpportunityDto, { page: true })
  getMeOpportunities(@Req() req: HttpRequest, @Query() query: OpportunityQueryDto) {
    return this.opportunities.list(req.principal!, query, true);
  }
  @Post('applications/:id/resume')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_postApplicationsIdResume',
    summary: 'POST /applications/:id/resume',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OpportunityApplicationDto)
  postApplicationsIdResume(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: OpportunityResumeInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.opportunities.confirmResume(req.principal!, id, input, auditActor(req)),
    );
  }
  @Get('me/application-resume')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_getMeApplicationResume',
    summary: 'GET /me/application-resume',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ResumeItemDto, { array: true })
  getMeApplicationResume(@Req() req: HttpRequest) {
    return this.opportunities.run(req.principal!, false, (tx) =>
      this.opportunities.snapshot(tx, req.principal!.id),
    );
  }
  @Get('org-center/:id/opportunities')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_getOrgCenterIdOpportunities',
    summary: 'GET /org-center/:id/opportunities',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OpportunityDto, { page: true })
  getOrgCenterIdOpportunities(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Query() query: OpportunityQueryDto,
  ) {
    return this.opportunities.list(
      req.principal!,
      { ...query, posterType: 'ORG', posterId: id },
      true,
    );
  }
  @Get('teams/:id/checklists')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_getTeamsIdChecklists',
    summary: 'GET /teams/:id/checklists',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(SeasonChecklistDto, { page: true })
  getTeamsIdChecklists(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Query() query: ChecklistQueryDto,
  ) {
    return this.checklists.list(req.principal!, query, id);
  }
}
