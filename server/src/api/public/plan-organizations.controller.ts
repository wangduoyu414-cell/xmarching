import { Settings } from '../../domain/site/settings';
import { GraphPublic } from '../../domain/ecosystem/graph-public';
import { GraphReadQueryDto, OrganizationPublicDto } from '../../domain/ecosystem/graph-public.dto';
import { Response } from 'express';
import { OrgMemberPatchDto } from '../../domain/ecosystem/organizations.dto';
import { GraphCatalog } from '../../domain/ecosystem/graph-catalog';
import { GraphOrganizations } from '../../domain/ecosystem/graph-organizations';
import { HttpRequest } from '../../common/http';
import { auditActor } from '../../common/audit';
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
import { ErrorResponseDto } from '../../common/response.dto';
import { BizException } from '../../common/errors/biz.exception';
import {
  OrganizationPatchDto,
  OrganizationDto,
  OrgMemberInputDto,
  OrgMemberDto,
  OrgCategoryDto,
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
import {
  PlanOkDto,
  PlanListQueryDto,
  PlanPayInputDto,
  PlanPaymentDto,
} from '../../domain/ecosystem/shared.dto';

@ApiTags('Plan · organizations · public')
@Controller('/api/v1')
export class PlanOrganizationsPublicController {
  constructor(
    private readonly catalog: GraphCatalog,
    private readonly publicViews: GraphPublic,
    private readonly settings: Settings,
    private readonly orgs: GraphOrganizations,
    private readonly idem: Idempotency,
  ) {}
  @Get('org-categories')
  @ApiOperation({
    operationId: 'PlanOrganizationsPublicController_getOrgCategories',
    summary: 'GET /api/v1/org-categories',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Public()
  @ApiDataResponse(OrgCategoryDto, { array: true })
  getOrgCategories(@Query() query: PlanListQueryDto) {
    return this.orgs.categories(query);
  }

  @Get('org-plans')
  @ApiOperation({
    operationId: 'PlanOrganizationsPublicController_getOrgPlans',
    summary: 'DRAFT · GET /api/v1/org-plans',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @Public()
  @ApiDataResponse(OrgPlanOfferDto, { array: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getOrgPlans() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'organizations',
      operationId: 'PlanOrganizationsPublicController_getOrgPlans',
    });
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
    summary: 'DRAFT · GET /api/v1/org-center/{orgId}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'orgId', type: String })
  @ApiDataResponse(OrgCenterDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getOrgCenterOrgid() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'organizations',
      operationId: 'PlanOrganizationsPublicController_getOrgCenterOrgid',
    });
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
    summary: 'DRAFT · GET /api/v1/org-center/{orgId}/products',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'orgId', type: String })
  @ApiDataResponse(OrgProductDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getOrgCenterOrgidProducts(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'organizations',
      operationId: 'PlanOrganizationsPublicController_getOrgCenterOrgidProducts',
    });
  }

  @Post('org-center/:orgId/products')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOrganizationsPublicController_postOrgCenterOrgidProducts',
    summary: 'DRAFT · POST /api/v1/org-center/{orgId}/products',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'orgId', type: String })
  @ApiDataResponse(OrgProductDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postOrgCenterOrgidProducts(@Body() _input: OrgProductInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'organizations',
      operationId: 'PlanOrganizationsPublicController_postOrgCenterOrgidProducts',
    });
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
    summary: 'DRAFT · GET /api/v1/org-center/{orgId}/stats',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'orgId', type: String })
  @ApiDataResponse(OrgStatsDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getOrgCenterOrgidStats() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'organizations',
      operationId: 'PlanOrganizationsPublicController_getOrgCenterOrgidStats',
    });
  }

  @Get('org-center/:orgId/subscriptions')
  @ApiOperation({
    operationId: 'PlanOrganizationsPublicController_getOrgCenterOrgidSubscriptions',
    summary: 'DRAFT · GET /api/v1/org-center/{orgId}/subscriptions',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'orgId', type: String })
  @ApiDataResponse(OrgSubscriptionDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getOrgCenterOrgidSubscriptions(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'organizations',
      operationId: 'PlanOrganizationsPublicController_getOrgCenterOrgidSubscriptions',
    });
  }

  @Post('org-center/:orgId/subscriptions')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOrganizationsPublicController_postOrgCenterOrgidSubscriptions',
    summary: 'DRAFT · POST /api/v1/org-center/{orgId}/subscriptions',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'orgId', type: String })
  @ApiDataResponse(OrgSubscriptionDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postOrgCenterOrgidSubscriptions(@Body() _input: OrgSubscriptionInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'organizations',
      operationId: 'PlanOrganizationsPublicController_postOrgCenterOrgidSubscriptions',
    });
  }

  @Post('org-subscriptions/:id/invoice-requests')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOrganizationsPublicController_postOrgSubscriptionsIdInvoiceRequests',
    summary: 'DRAFT · POST /api/v1/org-subscriptions/{id}/invoice-requests',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OrgInvoiceRequestDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postOrgSubscriptionsIdInvoiceRequests(@Body() _input: OrgInvoiceRequestInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'organizations',
      operationId: 'PlanOrganizationsPublicController_postOrgSubscriptionsIdInvoiceRequests',
    });
  }

  @Post('org-subscriptions/:id/pay')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOrganizationsPublicController_postOrgSubscriptionsIdPay',
    summary: 'DRAFT · POST /api/v1/org-subscriptions/{id}/pay',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PlanPaymentDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postOrgSubscriptionsIdPay(@Body() _input: PlanPayInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'organizations',
      operationId: 'PlanOrganizationsPublicController_postOrgSubscriptionsIdPay',
    });
  }

  @Delete('org-center/:orgId/products/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOrganizationsPublicController_deleteOrgCenterOrgidProductsId',
    summary: 'DRAFT · DELETE /api/v1/org-center/{orgId}/products/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'orgId', type: String })
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PlanOkDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  deleteOrgCenterOrgidProductsId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'organizations',
      operationId: 'PlanOrganizationsPublicController_deleteOrgCenterOrgidProductsId',
    });
  }

  @Patch('org-center/:orgId/products/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOrganizationsPublicController_patchOrgCenterOrgidProductsId',
    summary: 'DRAFT · PATCH /api/v1/org-center/{orgId}/products/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'orgId', type: String })
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OrgProductDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchOrgCenterOrgidProductsId(@Body() _input: OrgProductPatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'organizations',
      operationId: 'PlanOrganizationsPublicController_patchOrgCenterOrgidProductsId',
    });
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
}
