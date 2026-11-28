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
import { ApiTags, ApiOperation, ApiExtension, ApiParam, ApiResponse } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { ErrorResponseDto } from '../../common/response.dto';
import { BizException } from '../../common/errors/biz.exception';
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
    summary: 'DRAFT · GET /api/admin/v1/org-invoice-requests',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_organizations:read')
  @ApiDataResponse(OrgInvoiceRequestDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getOrgInvoiceRequests(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'organizations',
      operationId: 'PlanOrganizationsAdminController_getOrgInvoiceRequests',
    });
  }

  @Get('org-plans')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_getOrgPlans',
    summary: 'DRAFT · GET /api/admin/v1/org-plans',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_organizations:read')
  @ApiDataResponse(OrgPlanDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getOrgPlans(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'organizations',
      operationId: 'PlanOrganizationsAdminController_getOrgPlans',
    });
  }

  @Post('org-plans')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_postOrgPlans',
    summary: 'DRAFT · POST /api/admin/v1/org-plans',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_organizations:write')
  @HttpCode(200)
  @ApiDataResponse(OrgPlanDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postOrgPlans(@Body() _input: OrgPlanInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'organizations',
      operationId: 'PlanOrganizationsAdminController_postOrgPlans',
    });
  }

  @Get('org-promotions')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_getOrgPromotions',
    summary: 'DRAFT · GET /api/admin/v1/org-promotions',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_organizations:read')
  @ApiDataResponse(OrgPromotionDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getOrgPromotions(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'organizations',
      operationId: 'PlanOrganizationsAdminController_getOrgPromotions',
    });
  }

  @Post('org-promotions')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_postOrgPromotions',
    summary: 'DRAFT · POST /api/admin/v1/org-promotions',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_organizations:write')
  @HttpCode(200)
  @ApiDataResponse(OrgPromotionDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postOrgPromotions(@Body() _input: OrgPromotionInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'organizations',
      operationId: 'PlanOrganizationsAdminController_postOrgPromotions',
    });
  }

  @Get('org-subscriptions')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_getOrgSubscriptions',
    summary: 'DRAFT · GET /api/admin/v1/org-subscriptions',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_organizations:read')
  @ApiDataResponse(OrgSubscriptionDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getOrgSubscriptions(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'organizations',
      operationId: 'PlanOrganizationsAdminController_getOrgSubscriptions',
    });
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
    summary: 'DRAFT · GET /api/admin/v1/org-invoice-requests/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_organizations:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OrgInvoiceRequestDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getOrgInvoiceRequestsId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'organizations',
      operationId: 'PlanOrganizationsAdminController_getOrgInvoiceRequestsId',
    });
  }

  @Get('org-plans/:id')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_getOrgPlansId',
    summary: 'DRAFT · GET /api/admin/v1/org-plans/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_organizations:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OrgPlanDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getOrgPlansId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'organizations',
      operationId: 'PlanOrganizationsAdminController_getOrgPlansId',
    });
  }

  @Patch('org-plans/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_patchOrgPlansId',
    summary: 'DRAFT · PATCH /api/admin/v1/org-plans/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_organizations:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OrgPlanDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchOrgPlansId(@Body() _input: OrgPlanPatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'organizations',
      operationId: 'PlanOrganizationsAdminController_patchOrgPlansId',
    });
  }

  @Get('org-promotions/:id')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_getOrgPromotionsId',
    summary: 'DRAFT · GET /api/admin/v1/org-promotions/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_organizations:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OrgPromotionDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getOrgPromotionsId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'organizations',
      operationId: 'PlanOrganizationsAdminController_getOrgPromotionsId',
    });
  }

  @Patch('org-promotions/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_patchOrgPromotionsId',
    summary: 'DRAFT · PATCH /api/admin/v1/org-promotions/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_organizations:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OrgPromotionDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchOrgPromotionsId(@Body() _input: OrgPromotionPatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'organizations',
      operationId: 'PlanOrganizationsAdminController_patchOrgPromotionsId',
    });
  }

  @Get('org-subscriptions/:id')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_getOrgSubscriptionsId',
    summary: 'DRAFT · GET /api/admin/v1/org-subscriptions/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_organizations:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OrgSubscriptionDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getOrgSubscriptionsId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'organizations',
      operationId: 'PlanOrganizationsAdminController_getOrgSubscriptionsId',
    });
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
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_postOrgInvoiceRequestsIdIssue',
    summary: 'DRAFT · POST /api/admin/v1/org-invoice-requests/{id}/issue',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_organizations:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OrgInvoiceRequestDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postOrgInvoiceRequestsIdIssue(@Body() _input: InvoiceIssueInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'organizations',
      operationId: 'PlanOrganizationsAdminController_postOrgInvoiceRequestsIdIssue',
    });
  }

  @Post('org-subscriptions/:id/confirm-offline')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_postOrgSubscriptionsIdConfirmOffline',
    summary: 'DRAFT · POST /api/admin/v1/org-subscriptions/{id}/confirm-offline',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_organizations:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OrgSubscriptionDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postOrgSubscriptionsIdConfirmOffline(@Body() _input: ConfirmOfflineInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'organizations',
      operationId: 'PlanOrganizationsAdminController_postOrgSubscriptionsIdConfirmOffline',
    });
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
}
