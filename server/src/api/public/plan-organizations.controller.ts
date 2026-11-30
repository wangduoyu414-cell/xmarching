import { OrgBilling } from '../../domain/ecosystem/org-billing';
import { OrgCenter } from '../../domain/ecosystem/org-center';
import { Payments } from '../../domain/payments/payments';
import { PayDto, PaymentViewDto } from '../../domain/payments/payment.dto';
import { OrgQueryDto } from '../../domain/ecosystem/organizations.dto';
import { Settings } from '../../domain/site/settings';
import { GraphPublic } from '../../domain/ecosystem/graph-public';
import { GraphReadQueryDto, OrganizationPublicDto } from '../../domain/ecosystem/graph-public.dto';
import { Response } from 'express';
import { OrgMemberPatchDto } from '../../domain/ecosystem/organizations.dto';
import { GraphCatalog } from '../../domain/ecosystem/graph-catalog';
import { GraphOrganizations } from '../../domain/ecosystem/graph-organizations';
import { HttpRequest } from '../../common/http';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { Idempotency } from '../../common/redis-tools';
import { planWrite } from '../../common/plan-mutation';
import { PlanMutation } from '../../common/plan-mutation';
import {
  Controller,
  Header,
  Req,
  Res,
  Param,
  Body,
  Query,
  Get,
  Post,
  Patch,
  Delete,
  HttpCode,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiExtension,
  ApiParam,
  ApiResponse,
  ApiQuery,
} from '@nestjs/swagger';
import { Public } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import {
  OrganizationPatchDto,
  OrganizationDto,
  OrgMemberInputDto,
  OrgMemberDto,
  MyOrgMembershipDto,
  OrgCategoryPublicDto,
  OrgPlanOfferDto,
  OrgSubscriptionInputDto,
  OrgSubscriptionDto,
  OrgInvoiceRequestInputDto,
  OrgInvoiceRequestDto,
  OrgProductInputDto,
  OrgProductPatchDto,
  OrgProductDto,
  OrgStatsDto,
  OrgCenterDto,
} from '../../domain/ecosystem/organizations.dto';
import { PlanOkDto, PlanVersionDto, PlanListQueryDto } from '../../domain/ecosystem/shared.dto';

@ApiTags('Plan · organizations · public')
@Controller('/api/v1')
export class PlanOrganizationsPublicController {
  constructor(
    private readonly catalog: GraphCatalog,
    private readonly publicViews: GraphPublic,
    private readonly settings: Settings,
    private readonly orgs: GraphOrganizations,
    private readonly idem: Idempotency,
    private readonly billing: OrgBilling,
    private readonly center: OrgCenter,
    private readonly payments: Payments,
  ) {}
  @Get('me/org-memberships')
  @ApiOperation({
    operationId: 'PlanOrganizationsPublicController_getMeOrgMemberships',
    summary: 'GET /api/v1/me/org-memberships',
    description:
      'Current user only. Lists active organization memberships and active ORG_ADMIN access; excludes deleted/merged organizations and revoked, invited or expired access. Draft organizations remain visible to their members. Does not grant any new organization permissions.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MyOrgMembershipDto, { array: true })
  @ApiQuery({ name: 'lang', required: false, type: String })
  @Header('Cache-Control', 'no-store')
  async getMeOrgMemberships(@Req() req: HttpRequest) {
    return this.center.memberships(req.principal!, await this.settings.language(req));
  }
  @Get('org-categories')
  @ApiOperation({
    operationId: 'PlanOrganizationsPublicController_getOrgCategories',
    summary: 'GET /api/v1/org-categories',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Public()
  @ApiDataResponse(OrgCategoryPublicDto, { array: true })
  async getOrgCategories(@Query() query: GraphReadQueryDto, @Req() req: HttpRequest) {
    return this.orgs.categories(query, undefined, undefined, await this.settings.language(req));
  }

  @Get('org-plans')
  @ApiOperation({
    operationId: 'PlanOrganizationsPublicController_getOrgPlans',
    summary: 'GET /org-plans',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @Public()
  @ApiDataResponse(OrgPlanOfferDto, { array: true })
  async getOrgPlans(@Req() req: HttpRequest, @Query() query: OrgQueryDto) {
    const result = await this.billing.plans(req.principal, query);
    return 'items' in result ? result.items : [];
  }

  @Get('orgs')
  @ApiOperation({
    operationId: 'PlanOrganizationsPublicController_getOrgs',
    summary: 'GET /api/v1/orgs',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Public()
  @ApiDataResponse(OrganizationPublicDto, { page: true })
  @Header('Cache-Control', 'no-store')
  async getOrgs(@Req() req: HttpRequest, @Query() query: GraphReadQueryDto) {
    return this.publicViews.organizations(query, await this.settings.language(req));
  }

  @Get('org-center/:orgId')
  @ApiOperation({
    operationId: 'PlanOrganizationsPublicController_getOrgCenterOrgid',
    summary: 'GET /org-center/:orgId',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'orgId', type: String })
  @ApiDataResponse(OrgCenterDto)
  async getOrgCenterOrgid(@Req() req: HttpRequest, @Param('orgId') orgId: string) {
    return this.center.center(req.principal!, orgId);
  }

  @Get('orgs/:slug')
  @ApiOperation({
    operationId: 'PlanOrganizationsPublicController_getOrgsSlug',
    summary: 'GET /api/v1/orgs/{slug}',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Public()
  @ApiParam({ name: 'slug', type: String })
  @ApiDataResponse(OrganizationPublicDto)
  @ApiQuery({ name: 'lang', required: false, type: String })
  @ApiResponse({ status: 308, description: '旧机构入口重定向到合并后的公开档案' })
  async getOrgsSlug(
    @Req() req: HttpRequest,
    @Param('slug') slug: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const row = await this.publicViews.organization(slug, await this.settings.language(req));
    const canonicalSlug = String((row as Record<string, unknown>).slug);
    if (canonicalSlug !== slug)
      res.status(308).setHeader('Location', '/api/v1/orgs/' + canonicalSlug);
    res.setHeader('Cache-Control', 'no-store');
    return row;
  }

  @Get('org-center/:orgId/members')
  @ApiOperation({
    operationId: 'PlanOrganizationsPublicController_getOrgCenterOrgidMembers',
    summary: 'GET /api/v1/org-center/{orgId}/members',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'orgId', type: String })
  @ApiDataResponse(OrgMemberDto, { page: true })
  getOrgCenterOrgidMembers(
    @Req() req: HttpRequest,
    @Param('orgId') orgId: string,
    @Query() query: PlanListQueryDto,
  ) {
    return this.orgs.members(req.principal!, orgId, query);
  }

  @Post('org-center/:orgId/members')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOrganizationsPublicController_postOrgCenterOrgidMembers',
    summary: 'POST /api/v1/org-center/{orgId}/members',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @HttpCode(200)
  @ApiParam({ name: 'orgId', type: String })
  @ApiDataResponse(OrgMemberDto)
  postOrgCenterOrgidMembers(
    @Req() req: HttpRequest,
    @Param('orgId') orgId: string,
    @Body() input: OrgMemberInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.orgs.saveMember(req.principal!, orgId, input, auditActor(req)),
    );
  }

  @Get('org-center/:orgId/products')
  @ApiOperation({
    operationId: 'PlanOrganizationsPublicController_getOrgCenterOrgidProducts',
    summary: 'GET /org-center/:orgId/products',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'orgId', type: String })
  @ApiDataResponse(OrgProductDto, { page: true })
  async getOrgCenterOrgidProducts(
    @Req() req: HttpRequest,
    @Param('orgId') orgId: string,
    @Query() query: OrgQueryDto,
  ) {
    return this.center.products(req.principal!, { ...query, orgId });
  }

  @Post('org-center/:orgId/products')
  @ApiOperation({
    operationId: 'PlanOrganizationsPublicController_postOrgCenterOrgidProducts',
    summary: 'POST /org-center/:orgId/products',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'orgId', type: String })
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(OrgProductDto)
  async postOrgCenterOrgidProducts(
    @Req() req: HttpRequest,
    @Param('orgId') orgId: string,
    @Body() input: OrgProductInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.center.saveProduct(req.principal!, orgId, input, auditActor(req)),
    );
  }

  @Patch('org-center/:orgId/profile')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOrganizationsPublicController_patchOrgCenterOrgidProfile',
    summary: 'PATCH /api/v1/org-center/{orgId}/profile',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'orgId', type: String })
  @ApiDataResponse(OrganizationDto)
  patchOrgCenterOrgidProfile(
    @Req() req: HttpRequest,
    @Param('orgId') orgId: string,
    @Body() input: OrganizationPatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.catalog.save('orgs', req.principal!, input, auditActor(req), orgId),
    );
  }

  @Get('org-center/:orgId/stats')
  @ApiOperation({
    operationId: 'PlanOrganizationsPublicController_getOrgCenterOrgidStats',
    summary: 'GET /org-center/:orgId/stats',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'orgId', type: String })
  @ApiDataResponse(OrgStatsDto)
  async getOrgCenterOrgidStats(@Req() req: HttpRequest, @Param('orgId') orgId: string) {
    return this.center.stats(req.principal!, orgId);
  }

  @Get('org-center/:orgId/subscriptions')
  @ApiOperation({
    operationId: 'PlanOrganizationsPublicController_getOrgCenterOrgidSubscriptions',
    summary: 'GET /org-center/:orgId/subscriptions',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'orgId', type: String })
  @ApiDataResponse(OrgSubscriptionDto, { page: true })
  async getOrgCenterOrgidSubscriptions(
    @Req() req: HttpRequest,
    @Param('orgId') orgId: string,
    @Query() query: OrgQueryDto,
  ) {
    return this.billing.subscriptions(req.principal!, { ...query, orgId });
  }

  @Post('org-center/:orgId/subscriptions')
  @ApiOperation({
    operationId: 'PlanOrganizationsPublicController_postOrgCenterOrgidSubscriptions',
    summary: 'POST /org-center/:orgId/subscriptions',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'orgId', type: String })
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(OrgSubscriptionDto)
  async postOrgCenterOrgidSubscriptions(
    @Req() req: HttpRequest,
    @Param('orgId') orgId: string,
    @Body() input: OrgSubscriptionInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.billing.subscribe(req.principal!, orgId, input, auditActor(req)),
    );
  }

  @Post('org-subscriptions/:id/invoice-requests')
  @ApiOperation({
    operationId: 'PlanOrganizationsPublicController_postOrgSubscriptionsIdInvoiceRequests',
    summary: 'POST /org-subscriptions/:id/invoice-requests',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(OrgInvoiceRequestDto)
  async postOrgSubscriptionsIdInvoiceRequests(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: OrgInvoiceRequestInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.billing.invoiceRequest(req.principal!, id, input, auditActor(req)),
    );
  }

  @Post('org-subscriptions/:id/pay')
  @ApiOperation({
    operationId: 'PlanOrganizationsPublicController_postOrgSubscriptionsIdPay',
    summary: 'POST /org-subscriptions/:id/pay',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(PaymentViewDto)
  async postOrgSubscriptionsIdPay(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PayDto,
  ) {
    await this.billing.subscriptions(req.principal!, { page: 1, pageSize: 1 }, id);
    return planWrite(this.idem, req, () => this.payments.pay('ORG_SUBSCRIPTION', id, input, req));
  }

  @Delete('org-center/:orgId/products/:id')
  @ApiOperation({
    operationId: 'PlanOrganizationsPublicController_deleteOrgCenterOrgidProductsId',
    summary: 'DELETE /org-center/:orgId/products/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'orgId', type: String })
  @ApiParam({ name: 'id', type: String })
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(PlanOkDto)
  async deleteOrgCenterOrgidProductsId(
    @Req() req: HttpRequest,
    @Param('orgId') orgId: string,
    @Param('id') id: string,
  ) {
    return planWrite(this.idem, req, () =>
      this.center.removeProduct(req.principal!, id, auditActor(req), orgId),
    );
  }

  @Patch('org-center/:orgId/products/:id')
  @ApiOperation({
    operationId: 'PlanOrganizationsPublicController_patchOrgCenterOrgidProductsId',
    summary: 'PATCH /org-center/:orgId/products/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'orgId', type: String })
  @ApiParam({ name: 'id', type: String })
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(OrgProductDto)
  async patchOrgCenterOrgidProductsId(
    @Req() req: HttpRequest,
    @Param('orgId') orgId: string,
    @Param('id') id: string,
    @Body() input: OrgProductPatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.center.saveProduct(req.principal!, orgId, input, auditActor(req), id),
    );
  }

  @Patch('org-center/:orgId/members/:id')
  @PlanMutation()
  @HttpCode(200)
  @ApiOperation({
    operationId: 'PlanOrganizationsPublicController_patchMember',
    summary: 'PATCH /api/v1/org-center/{orgId}/members/{id}',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(OrgMemberDto)
  @ApiParam({ name: 'orgId', type: String })
  @ApiParam({ name: 'id', type: String })
  patchMember(
    @Req() req: HttpRequest,
    @Param('orgId') orgId: string,
    @Param('id') id: string,
    @Body() input: OrgMemberPatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.orgs.saveMember(req.principal!, orgId, input, auditActor(req), id),
    );
  }

  @Post('org-center/:orgId/members/:id/revoke')
  @PlanMutation()
  @HttpCode(200)
  @ApiOperation({
    operationId: 'PlanOrganizationsPublicController_revokeMember',
    summary: 'POST /api/v1/org-center/{orgId}/members/{id}/revoke',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(OrgMemberDto)
  @ApiParam({ name: 'orgId', type: String })
  @ApiParam({ name: 'id', type: String })
  revokeMember(
    @Req() req: HttpRequest,
    @Param('orgId') orgId: string,
    @Param('id') id: string,
    @Body() input: OrgMemberPatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.orgs.saveMember(req.principal!, orgId, input, auditActor(req), id, true),
    );
  }
  @Get('orgs/:orgId/products')
  @ApiOperation({
    operationId: 'PlanOrganizationsPublicController_getOrgsOrgidProducts',
    summary: 'GET /orgs/:orgId/products',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @Public()
  @ApiParam({ name: 'orgId', type: String })
  @ApiDataResponse(OrgProductDto, { page: true })
  async getOrgsOrgidProducts(
    @Req() req: HttpRequest,
    @Param('orgId') orgId: string,
    @Query() query: OrgQueryDto,
  ) {
    return this.center.products(undefined, { ...query, orgId });
  }
  @Get('orgs/:orgId/products/:id')
  @ApiOperation({
    operationId: 'PlanOrganizationsPublicController_getOrgsOrgidProductsId',
    summary: 'GET /orgs/:orgId/products/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @Public()
  @ApiParam({ name: 'orgId', type: String })
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OrgProductDto)
  async getOrgsOrgidProductsId(
    @Req() req: HttpRequest,
    @Param('orgId') orgId: string,
    @Param('id') id: string,
    @Query() query: OrgQueryDto,
  ) {
    return this.center.products(undefined, { ...query, orgId }, id);
  }
  @Get('org-center/:orgId/invoice-requests')
  @ApiOperation({
    operationId: 'PlanOrganizationsPublicController_getOrgCenterOrgidInvoiceRequests',
    summary: 'GET /org-center/:orgId/invoice-requests',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'orgId', type: String })
  @ApiDataResponse(OrgInvoiceRequestDto, { page: true })
  async getOrgCenterOrgidInvoiceRequests(
    @Req() req: HttpRequest,
    @Param('orgId') orgId: string,
    @Query() query: OrgQueryDto,
  ) {
    return this.billing.invoices(req.principal!, { ...query, orgId });
  }
  @Get('org-subscriptions/:id')
  @ApiOperation({
    operationId: 'PlanOrganizationsPublicController_getOrgSubscriptionsId',
    summary: 'GET /org-subscriptions/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OrgSubscriptionDto)
  async getOrgSubscriptionsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.billing.subscriptions(req.principal!, { page: 1, pageSize: 1 }, id);
  }
  @Get('org-subscriptions/:id/payment')
  @ApiOperation({
    operationId: 'PlanOrganizationsPublicController_getOrgSubscriptionsIdPayment',
    summary: 'GET /org-subscriptions/:id/payment',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PaymentViewDto, { nullable: true })
  async getOrgSubscriptionsIdPayment(@Req() req: HttpRequest, @Param('id') id: string) {
    await this.billing.subscriptions(req.principal!, { page: 1, pageSize: 1 }, id);
    return this.payments.status('ORG_SUBSCRIPTION', id, req.principal!.id);
  }
  @Post('org-subscriptions/:id/cancel')
  @ApiOperation({
    operationId: 'PlanOrganizationsPublicController_postOrgSubscriptionsIdCancel',
    summary: 'POST /org-subscriptions/:id/cancel',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(PlanOkDto)
  async postOrgSubscriptionsIdCancel(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanVersionDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.billing.cancel(req.principal!, id, input.version, auditActor(req)),
    );
  }
  @Post('org-subscriptions/:id/payment/close')
  @ApiOperation({
    operationId: 'PlanOrganizationsPublicController_postOrgSubscriptionsIdPaymentClose',
    summary: 'POST /org-subscriptions/:id/payment/close',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(PlanOkDto)
  async postOrgSubscriptionsIdPaymentClose(@Req() req: HttpRequest, @Param('id') id: string) {
    await this.billing.subscriptions(req.principal!, { page: 1, pageSize: 1 }, id);
    return planWrite(this.idem, req, () =>
      this.payments.close('ORG_SUBSCRIPTION', id, req.principal!.id),
    );
  }
}
