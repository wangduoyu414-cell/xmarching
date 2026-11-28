import { PlanMutation } from '../../common/plan-mutation';
import { Controller, Body, Query, Get, Post, Patch, Delete, HttpCode } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension, ApiParam, ApiResponse } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { ErrorResponseDto } from '../../common/response.dto';
import { BizException } from '../../common/errors/biz.exception';
import {
  OrganizationInputDto,
  OrganizationPatchDto,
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
  @Get('org-categories')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_getOrgCategories',
    summary: 'DRAFT · GET /api/admin/v1/org-categories',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_organizations:read')
  @ApiDataResponse(OrgCategoryDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getOrgCategories(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'organizations',
      operationId: 'PlanOrganizationsAdminController_getOrgCategories',
    });
  }

  @Post('org-categories')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_postOrgCategories',
    summary: 'DRAFT · POST /api/admin/v1/org-categories',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_organizations:write')
  @HttpCode(200)
  @ApiDataResponse(OrgCategoryDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postOrgCategories(@Body() _input: OrgCategoryInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'organizations',
      operationId: 'PlanOrganizationsAdminController_postOrgCategories',
    });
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
    summary: 'DRAFT · GET /api/admin/v1/orgs',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_organizations:read')
  @ApiDataResponse(OrganizationDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getOrgs(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'organizations',
      operationId: 'PlanOrganizationsAdminController_getOrgs',
    });
  }

  @Post('orgs')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_postOrgs',
    summary: 'DRAFT · POST /api/admin/v1/orgs',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_organizations:write')
  @HttpCode(200)
  @ApiDataResponse(OrganizationDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postOrgs(@Body() _input: OrganizationInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'organizations',
      operationId: 'PlanOrganizationsAdminController_postOrgs',
    });
  }

  @Get('org-categories/:id')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_getOrgCategoriesId',
    summary: 'DRAFT · GET /api/admin/v1/org-categories/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_organizations:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OrgCategoryDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getOrgCategoriesId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'organizations',
      operationId: 'PlanOrganizationsAdminController_getOrgCategoriesId',
    });
  }

  @Patch('org-categories/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_patchOrgCategoriesId',
    summary: 'DRAFT · PATCH /api/admin/v1/org-categories/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_organizations:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OrgCategoryDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchOrgCategoriesId(@Body() _input: OrgCategoryPatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'organizations',
      operationId: 'PlanOrganizationsAdminController_patchOrgCategoriesId',
    });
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
    summary: 'DRAFT · DELETE /api/admin/v1/orgs/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_organizations:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PlanOkDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  deleteOrgsId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'organizations',
      operationId: 'PlanOrganizationsAdminController_deleteOrgsId',
    });
  }

  @Get('orgs/:id')
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_getOrgsId',
    summary: 'DRAFT · GET /api/admin/v1/orgs/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_organizations:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OrganizationDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getOrgsId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'organizations',
      operationId: 'PlanOrganizationsAdminController_getOrgsId',
    });
  }

  @Patch('orgs/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_patchOrgsId',
    summary: 'DRAFT · PATCH /api/admin/v1/orgs/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_organizations:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OrganizationDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchOrgsId(@Body() _input: OrganizationPatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'organizations',
      operationId: 'PlanOrganizationsAdminController_patchOrgsId',
    });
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
    summary: 'DRAFT · POST /api/admin/v1/orgs/{id}/offline',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_organizations:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OrganizationDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postOrgsIdOffline(@Body() _input: PlanVersionDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'organizations',
      operationId: 'PlanOrganizationsAdminController_postOrgsIdOffline',
    });
  }

  @Post('orgs/:id/publish')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOrganizationsAdminController_postOrgsIdPublish',
    summary: 'DRAFT · POST /api/admin/v1/orgs/{id}/publish',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_organizations:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OrganizationDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postOrgsIdPublish(@Body() _input: PlanVersionDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'organizations',
      operationId: 'PlanOrganizationsAdminController_postOrgsIdPublish',
    });
  }
}
