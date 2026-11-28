import { PlanMutation } from '../../common/plan-mutation';
import { Controller, Body, Query, Get, Post, Patch, HttpCode } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension, ApiParam, ApiResponse } from '@nestjs/swagger';
import { Public } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { ErrorResponseDto } from '../../common/response.dto';
import { BizException } from '../../common/errors/biz.exception';
import {
  MarketItemInputDto,
  MarketItemPatchDto,
  MarketItemDto,
  MarketPurchaseInputDto,
  MarketLicenseDto,
  CreatorSaleDto,
  CreatorSettlementDto,
} from '../../domain/ecosystem/market.dto';
import { PlanFileDto, PlanListQueryDto } from '../../domain/ecosystem/shared.dto';

@ApiTags('Plan · market · public')
@Controller('/api/v1')
export class PlanMarketPublicController {
  @Get('market/items')
  @ApiOperation({
    operationId: 'PlanMarketPublicController_getMarketItems',
    summary: 'DRAFT · GET /api/v1/market/items',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @Public()
  @ApiDataResponse(MarketItemDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getMarketItems(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'market',
      operationId: 'PlanMarketPublicController_getMarketItems',
    });
  }

  @Get('studio/items')
  @ApiOperation({
    operationId: 'PlanMarketPublicController_getStudioItems',
    summary: 'DRAFT · GET /api/v1/studio/items',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiDataResponse(MarketItemDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getStudioItems(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'market',
      operationId: 'PlanMarketPublicController_getStudioItems',
    });
  }

  @Post('studio/items')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanMarketPublicController_postStudioItems',
    summary: 'DRAFT · POST /api/v1/studio/items',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiDataResponse(MarketItemDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postStudioItems(@Body() _input: MarketItemInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'market',
      operationId: 'PlanMarketPublicController_postStudioItems',
    });
  }

  @Get('studio/sales')
  @ApiOperation({
    operationId: 'PlanMarketPublicController_getStudioSales',
    summary: 'DRAFT · GET /api/v1/studio/sales',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiDataResponse(CreatorSaleDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getStudioSales(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'market',
      operationId: 'PlanMarketPublicController_getStudioSales',
    });
  }

  @Get('studio/settlements')
  @ApiOperation({
    operationId: 'PlanMarketPublicController_getStudioSettlements',
    summary: 'DRAFT · GET /api/v1/studio/settlements',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiDataResponse(CreatorSettlementDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getStudioSettlements(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'market',
      operationId: 'PlanMarketPublicController_getStudioSettlements',
    });
  }

  @Get('market/items/:id')
  @ApiOperation({
    operationId: 'PlanMarketPublicController_getMarketItemsId',
    summary: 'DRAFT · GET /api/v1/market/items/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @Public()
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(MarketItemDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getMarketItemsId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'market',
      operationId: 'PlanMarketPublicController_getMarketItemsId',
    });
  }

  @Patch('studio/items/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanMarketPublicController_patchStudioItemsId',
    summary: 'DRAFT · PATCH /api/v1/studio/items/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(MarketItemDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchStudioItemsId(@Body() _input: MarketItemPatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'market',
      operationId: 'PlanMarketPublicController_patchStudioItemsId',
    });
  }

  @Post('market/items/:id/purchase')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanMarketPublicController_postMarketItemsIdPurchase',
    summary: 'DRAFT · POST /api/v1/market/items/{id}/purchase',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(MarketLicenseDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postMarketItemsIdPurchase(@Body() _input: MarketPurchaseInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'market',
      operationId: 'PlanMarketPublicController_postMarketItemsIdPurchase',
    });
  }

  @Post('studio/items/:id/submit')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanMarketPublicController_postStudioItemsIdSubmit',
    summary: 'DRAFT · POST /api/v1/studio/items/{id}/submit',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(MarketItemDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postStudioItemsIdSubmit() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'market',
      operationId: 'PlanMarketPublicController_postStudioItemsIdSubmit',
    });
  }

  @Get('licenses/:id/download')
  @ApiOperation({
    operationId: 'PlanMarketPublicController_getLicensesIdDownload',
    summary: 'DRAFT · GET /api/v1/licenses/{id}/download',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PlanFileDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getLicensesIdDownload() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'market',
      operationId: 'PlanMarketPublicController_getLicensesIdDownload',
    });
  }
}
