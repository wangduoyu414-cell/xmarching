import { OrgBilling } from '../../domain/ecosystem/org-billing';
import { OrgCenter } from '../../domain/ecosystem/org-center';
import { Payments } from '../../domain/payments/payments';
import {
  PaymentViewDto,
  AdminPaymentRecordDto,
  OnlineRefundDto,
} from '../../domain/payments/payment.dto';
import {
  OrgQueryDto,
  OrgInvoiceRejectDto,
  OrgOfflineRefundDto,
  AdminOrgProductInputDto,
} from '../../domain/ecosystem/organizations.dto';
import { OrganizationAdminPatchDto } from '../../domain/ecosystem/organizations.dto';
import { GraphCatalog } from '../../domain/ecosystem/graph-catalog';
import { GraphOrganizations } from '../../domain/ecosystem/graph-organizations';
import { HttpRequest } from '../../common/http';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { Idempotency } from '../../common/redis-tools';
import { planWrite } from '../../common/plan-mutation';
import {
  OrgMemberDto,
  OrgMemberInputDto,
  OrgMemberPatchDto,
} from '../../domain/ecosystem/organizations.dto';
import { PlanMutation } from '../../common/plan-mutation';
import {
  Controller,
  Header,
  Req,
  Param,
  Body,
  Query,
  Get,
  Post,
  Patch,
  Delete,
  HttpCode,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension, ApiParam } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import {
  OrganizationInputDto,
  OrganizationDto,
  OrgCategoryInputDto,
  OrgCategoryPatchDto,
  OrgCategoryDto,
  OrgPlanInputDto,
  OrgPlanPatchDto,
  OrgPlanDto,
  OrgPromotionInputDto,
  OrgPromotionPatchDto,
  OrgPromotionDto,
  OrgSubscriptionDto,
  OrgInvoiceRequestDto,
  InvoiceIssueInputDto,
  OrgProductDto,
  OrgProductPatchDto,
  OrgCenterDto,
} from '../../domain/ecosystem/organizations.dto';
import {
  PlanOkDto,
  PlanVersionDto,
  PlanListQueryDto,
  ConfirmOfflineInputDto,
} from '../../domain/ecosystem/shared.dto';

@ApiTags('Plan · organizations · admin')
@AdminAudience()
@Controller('/api/admin/v1')
export class PlanOrganizationsAdminController {
  constructor(
    private readonly catalog: GraphCatalog,
    private readonly orgs: GraphOrganizations,
    private readonly idem: Idempotency,
    private readonly billing: OrgBilling,
    private readonly center: OrgCenter,
    private readonly payments: Payments,
  ) {}
  @Get('org-categories')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_getOrgCategories',
    summary: 'GET /api/admin/v1/org-categories',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_organizations:read')
  @ApiDataResponse(OrgCategoryDto, { page: true })
  getOrgCategories(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.orgs.categories(query, req.principal!);
  }

  @Post('org-categories')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_postOrgCategories',
    summary: 'POST /api/admin/v1/org-categories',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_organizations:write')
  @HttpCode(200)
  @ApiDataResponse(OrgCategoryDto)
  @TransactionalAudit()
  postOrgCategories(@Req() req: HttpRequest, @Body() input: OrgCategoryInputDto) {
    return planWrite(this.idem, req, () =>
      this.orgs.saveCategory(req.principal!, input, auditActor(req)),
    );
  }

  @Get('org-invoice-requests')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_getOrgInvoiceRequests',
    summary: 'GET /org-invoice-requests',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_organizations:read')
  @ApiDataResponse(OrgInvoiceRequestDto, { page: true })
  async getOrgInvoiceRequests(@Req() req: HttpRequest, @Query() query: OrgQueryDto) {
    return this.billing.invoices(req.principal!, query);
  }

  @Get('org-plans')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_getOrgPlans',
    summary: 'GET /org-plans',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_organizations:read')
  @ApiDataResponse(OrgPlanDto, { page: true })
  async getOrgPlans(@Req() req: HttpRequest, @Query() query: OrgQueryDto) {
    return this.billing.plans(req.principal!, query);
  }

  @Post('org-plans')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_postOrgPlans',
    summary: 'POST /org-plans',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_organizations:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(OrgPlanDto)
  async postOrgPlans(@Req() req: HttpRequest, @Body() input: OrgPlanInputDto) {
    return planWrite(this.idem, req, () =>
      this.billing.savePlan(req.principal!, input, auditActor(req)),
    );
  }

  @Get('org-promotions')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_getOrgPromotions',
    summary: 'GET /org-promotions',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_organizations:read')
  @ApiDataResponse(OrgPromotionDto, { page: true })
  async getOrgPromotions(@Req() req: HttpRequest, @Query() query: OrgQueryDto) {
    return this.billing.promotions(req.principal!, query);
  }

  @Post('org-promotions')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_postOrgPromotions',
    summary: 'POST /org-promotions',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_organizations:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(OrgPromotionDto)
  async postOrgPromotions(@Req() req: HttpRequest, @Body() input: OrgPromotionInputDto) {
    return planWrite(this.idem, req, () =>
      this.billing.savePromotion(req.principal!, input, auditActor(req)),
    );
  }

  @Get('org-subscriptions')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_getOrgSubscriptions',
    summary: 'GET /org-subscriptions',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_organizations:read')
  @ApiDataResponse(OrgSubscriptionDto, { page: true })
  async getOrgSubscriptions(@Req() req: HttpRequest, @Query() query: OrgQueryDto) {
    return this.billing.subscriptions(req.principal!, query);
  }

  @Get('orgs')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_getOrgs',
    summary: 'GET /api/admin/v1/orgs',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_organizations:read')
  @ApiDataResponse(OrganizationDto, { page: true })
  getOrgs(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.catalog.list('orgs', query, req.principal!);
  }

  @Post('orgs')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_postOrgs',
    summary: 'POST /api/admin/v1/orgs',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_organizations:write')
  @HttpCode(200)
  @ApiDataResponse(OrganizationDto)
  @TransactionalAudit()
  postOrgs(@Req() req: HttpRequest, @Body() input: OrganizationInputDto) {
    return planWrite(this.idem, req, () =>
      this.catalog.save('orgs', req.principal!, input, auditActor(req)),
    );
  }

  @Get('org-categories/:id')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_getOrgCategoriesId',
    summary: 'GET /api/admin/v1/org-categories/{id}',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_organizations:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OrgCategoryDto)
  getOrgCategoriesId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.orgs.categories(new PlanListQueryDto(), req.principal!, id);
  }

  @Patch('org-categories/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_patchOrgCategoriesId',
    summary: 'PATCH /api/admin/v1/org-categories/{id}',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_organizations:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OrgCategoryDto)
  @TransactionalAudit()
  patchOrgCategoriesId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: OrgCategoryPatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.orgs.saveCategory(req.principal!, input, auditActor(req), id),
    );
  }

  @Get('org-invoice-requests/:id')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_getOrgInvoiceRequestsId',
    summary: 'GET /org-invoice-requests/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_organizations:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OrgInvoiceRequestDto)
  async getOrgInvoiceRequestsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.billing.invoices(req.principal!, { page: 1, pageSize: 1 }, id);
  }

  @Get('org-plans/:id')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_getOrgPlansId',
    summary: 'GET /org-plans/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_organizations:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OrgPlanDto)
  async getOrgPlansId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.billing.plans(req.principal!, { page: 1, pageSize: 1 }, id);
  }

  @Patch('org-plans/:id')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_patchOrgPlansId',
    summary: 'PATCH /org-plans/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_organizations:write')
  @ApiParam({ name: 'id', type: String })
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(OrgPlanDto)
  async patchOrgPlansId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: OrgPlanPatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.billing.savePlan(req.principal!, input, auditActor(req), id),
    );
  }

  @Get('org-promotions/:id')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_getOrgPromotionsId',
    summary: 'GET /org-promotions/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_organizations:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OrgPromotionDto)
  async getOrgPromotionsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.billing.promotions(req.principal!, { page: 1, pageSize: 1 }, id);
  }

  @Patch('org-promotions/:id')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_patchOrgPromotionsId',
    summary: 'PATCH /org-promotions/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_organizations:write')
  @ApiParam({ name: 'id', type: String })
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(OrgPromotionDto)
  async patchOrgPromotionsId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: OrgPromotionPatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.billing.savePromotion(req.principal!, input, auditActor(req), id),
    );
  }

  @Get('org-subscriptions/:id')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_getOrgSubscriptionsId',
    summary: 'GET /org-subscriptions/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_organizations:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OrgSubscriptionDto)
  async getOrgSubscriptionsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.billing.subscriptions(req.principal!, { page: 1, pageSize: 1 }, id);
  }

  @Delete('orgs/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_deleteOrgsId',
    summary: 'DELETE /api/admin/v1/orgs/{id}',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_organizations:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PlanOkDto)
  @TransactionalAudit()
  deleteOrgsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return planWrite(this.idem, req, () =>
      this.catalog.state('orgs', req.principal!, id, 'delete', undefined, auditActor(req)),
    );
  }

  @Get('orgs/:id')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_getOrgsId',
    summary: 'GET /api/admin/v1/orgs/{id}',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_organizations:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OrganizationDto)
  getOrgsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.catalog.detail('orgs', id, req.principal!);
  }

  @Patch('orgs/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_patchOrgsId',
    summary: 'PATCH /api/admin/v1/orgs/{id}',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_organizations:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OrganizationDto)
  @TransactionalAudit()
  patchOrgsId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: OrganizationAdminPatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.catalog.save('orgs', req.principal!, input, auditActor(req), id),
    );
  }

  @Post('org-invoice-requests/:id/issue')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_postOrgInvoiceRequestsIdIssue',
    summary: 'POST /org-invoice-requests/:id/issue',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_organizations:write')
  @ApiParam({ name: 'id', type: String })
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(OrgInvoiceRequestDto)
  async postOrgInvoiceRequestsIdIssue(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: InvoiceIssueInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.billing.invoiceDecision(req.principal!, id, input, auditActor(req)),
    );
  }

  @Post('org-subscriptions/:id/confirm-offline')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_postOrgSubscriptionsIdConfirmOffline',
    summary: 'POST /org-subscriptions/:id/confirm-offline',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_organizations:write')
  @ApiParam({ name: 'id', type: String })
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(OrgSubscriptionDto)
  async postOrgSubscriptionsIdConfirmOffline(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: ConfirmOfflineInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.billing.offline(req.principal!, id, input, auditActor(req)),
    );
  }

  @Post('orgs/:id/offline')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_postOrgsIdOffline',
    summary: 'POST /api/admin/v1/orgs/{id}/offline',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_organizations:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OrganizationDto)
  @TransactionalAudit()
  postOrgsIdOffline(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanVersionDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.catalog.state('orgs', req.principal!, id, 'offline', input.version, auditActor(req)),
    );
  }

  @Post('orgs/:id/publish')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_postOrgsIdPublish',
    summary: 'POST /api/admin/v1/orgs/{id}/publish',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_organizations:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OrganizationDto)
  @TransactionalAudit()
  postOrgsIdPublish(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanVersionDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.catalog.state('orgs', req.principal!, id, 'publish', input.version, auditActor(req)),
    );
  }

  @Get('orgs/:orgId/members')
  @RequirePermissions('ecosystem_organizations:read')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_getMembers',
    summary: 'GET /api/admin/v1/orgs/{orgId}/members',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(OrgMemberDto, { page: true })
  @ApiParam({ name: 'orgId', type: String })
  getMembers(
    @Req() req: HttpRequest,
    @Param('orgId') orgId: string,
    @Query() query: PlanListQueryDto,
  ) {
    return this.orgs.members(req.principal!, orgId, query);
  }

  @Post('orgs/:orgId/members')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @RequirePermissions('ecosystem_organizations:write')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_postMember',
    summary: 'POST /api/admin/v1/orgs/{orgId}/members',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(OrgMemberDto)
  @ApiParam({ name: 'orgId', type: String })
  postMember(
    @Req() req: HttpRequest,
    @Param('orgId') orgId: string,
    @Body() input: OrgMemberInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.orgs.saveMember(req.principal!, orgId, input, auditActor(req)),
    );
  }

  @Patch('orgs/:orgId/members/:id')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @RequirePermissions('ecosystem_organizations:write')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_patchMember',
    summary: 'PATCH /api/admin/v1/orgs/{orgId}/members/{id}',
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

  @Post('orgs/:orgId/members/:id/revoke')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @RequirePermissions('ecosystem_organizations:write')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_revokeMember',
    summary: 'POST /api/admin/v1/orgs/{orgId}/members/{id}/revoke',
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
  @Get('org-products')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_getOrgProducts',
    summary: 'GET /org-products',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_organizations:read')
  @ApiDataResponse(OrgProductDto, { page: true })
  async getOrgProducts(@Req() req: HttpRequest, @Query() query: OrgQueryDto) {
    return this.center.products(req.principal!, query);
  }
  @Get('org-products/:id')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_getOrgProductsId',
    summary: 'GET /org-products/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_organizations:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OrgProductDto)
  async getOrgProductsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.center.products(req.principal!, { page: 1, pageSize: 1 }, id);
  }
  @Get('orgs/:orgId/center')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_getOrgsOrgidCenter',
    summary: 'GET /orgs/:orgId/center',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_organizations:read')
  @ApiParam({ name: 'orgId', type: String })
  @ApiDataResponse(OrgCenterDto)
  async getOrgsOrgidCenter(@Req() req: HttpRequest, @Param('orgId') orgId: string) {
    return this.center.center(req.principal!, orgId);
  }
  @Get('org-subscriptions/:id/payments')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_getOrgSubscriptionsIdPayments',
    summary: 'GET /org-subscriptions/:id/payments',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_organizations:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(AdminPaymentRecordDto, { array: true })
  async getOrgSubscriptionsIdPayments(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.payments.history('ORG_SUBSCRIPTION', id);
  }
  @Post('org-products')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_postOrgProducts',
    summary: 'POST /org-products',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_organizations:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(OrgProductDto)
  async postOrgProducts(@Req() req: HttpRequest, @Body() input: AdminOrgProductInputDto) {
    return planWrite(this.idem, req, () =>
      this.center.saveProduct(req.principal!, input.orgId, input, auditActor(req)),
    );
  }
  @Patch('org-products/:id')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_patchOrgProductsId',
    summary: 'PATCH /org-products/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_organizations:write')
  @ApiParam({ name: 'id', type: String })
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(OrgProductDto)
  async patchOrgProductsId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: OrgProductPatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.center.saveProduct(req.principal!, undefined, input, auditActor(req), id),
    );
  }
  @Delete('org-products/:id')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_deleteOrgProductsId',
    summary: 'DELETE /org-products/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_organizations:write')
  @ApiParam({ name: 'id', type: String })
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(PlanOkDto)
  async deleteOrgProductsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return planWrite(this.idem, req, () =>
      this.center.removeProduct(req.principal!, id, auditActor(req)),
    );
  }
  @Post('org-invoice-requests/:id/reject')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_postOrgInvoiceRequestsIdReject',
    summary: 'POST /org-invoice-requests/:id/reject',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_organizations:write')
  @ApiParam({ name: 'id', type: String })
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(OrgInvoiceRequestDto)
  async postOrgInvoiceRequestsIdReject(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: OrgInvoiceRejectDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.billing.invoiceDecision(req.principal!, id, input, auditActor(req), true),
    );
  }
  @Post('org-subscriptions/:id/cancel')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_postOrgSubscriptionsIdCancel',
    summary: 'POST /org-subscriptions/:id/cancel',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_organizations:write')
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
  @Post('org-subscriptions/:id/payment/refund')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_postOrgSubscriptionsIdPaymentRefund',
    summary: 'POST /org-subscriptions/:id/payment/refund',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_organizations:write')
  @ApiParam({ name: 'id', type: String })
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(PaymentViewDto)
  async postOrgSubscriptionsIdPaymentRefund(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: OnlineRefundDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.payments.refund('ORG_SUBSCRIPTION', id, input, auditActor(req)),
    );
  }
  @Post('org-subscriptions/:id/refund-offline')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_postOrgSubscriptionsIdRefundOffline',
    summary: 'POST /org-subscriptions/:id/refund-offline',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_organizations:write')
  @ApiParam({ name: 'id', type: String })
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(OrgSubscriptionDto)
  async postOrgSubscriptionsIdRefundOffline(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: OrgOfflineRefundDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.billing.offlineRefund(req.principal!, id, input, auditActor(req)),
    );
  }
  @Post('org-subscriptions/:id/payments/:paymentId/refresh')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_postOrgSubscriptionsIdPaymentsPaymentidRefresh',
    summary: 'POST /org-subscriptions/:id/payments/:paymentId/refresh',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_organizations:write')
  @ApiParam({ name: 'id', type: String })
  @ApiParam({ name: 'paymentId', type: String })
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(PaymentViewDto)
  async postOrgSubscriptionsIdPaymentsPaymentidRefresh(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Param('paymentId') paymentId: string,
  ) {
    return planWrite(this.idem, req, () =>
      this.payments.refresh('ORG_SUBSCRIPTION', id, paymentId),
    );
  }
}
