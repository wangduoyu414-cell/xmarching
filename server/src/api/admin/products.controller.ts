import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions, RequireAnyPermissions } from '../../common/security';
import { ApiDataResponse, ApiEmptyResponse } from '../../common/openapi';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import { ContentSortDto } from '../../domain/content/shared.dto';
import { ContentCatalog } from '../../domain/content/catalog';
import { Products } from '../../domain/products/products';
import { ProductSkus } from '../../domain/products/skus';
import {
  ProductCategoryQueryDto,
  AdminProductCategoryDto,
  ProductCategoryInputDto,
  ProductCategoryPatchDto,
  AdminProductQueryDto,
  AdminProductDto,
  ProductInputDto,
  ProductPatchDto,
  ProductSkuInputDto,
  ProductSkuPatchDto,
  AdminProductSkuDto,
  StockAdjustDto,
  StockResultDto,
  InventoryQueryDto,
  InventoryLogDto,
} from '../../domain/products/product.dto';
@ApiTags('Product category administration')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/product-categories')
export class AdminProductCategoriesController {
  constructor(private readonly catalog: ContentCatalog) {}
  @Get()
  @RequirePermissions('product:read')
  @ApiDataResponse(AdminProductCategoryDto, { page: true })
  list(@Query() q: ProductCategoryQueryDto) {
    return this.catalog.list('PRODUCT_CATEGORY', q);
  }
  @Put('sort')
  @HttpCode(204)
  @RequirePermissions('product:write')
  @ApiEmptyResponse()
  sort(@Body() input: ContentSortDto, @Req() req: HttpRequest) {
    return this.catalog.sort('PRODUCT_CATEGORY', input.items, auditActor(req));
  }
  @Get(':id')
  @RequirePermissions('product:read')
  @ApiDataResponse(AdminProductCategoryDto)
  detail(@Param('id') id: string) {
    return this.catalog.detail('PRODUCT_CATEGORY', id);
  }
  @Post()
  @RequirePermissions('product:write')
  @ApiDataResponse(AdminProductCategoryDto, { status: 201 })
  create(@Body() input: ProductCategoryInputDto, @Req() req: HttpRequest) {
    return this.catalog.save('PRODUCT_CATEGORY', input, req.principal!, auditActor(req));
  }
  @Patch(':id')
  @RequirePermissions('product:write')
  @ApiDataResponse(AdminProductCategoryDto)
  update(@Param('id') id: string, @Body() input: ProductCategoryPatchDto, @Req() req: HttpRequest) {
    return this.catalog.save('PRODUCT_CATEGORY', input, req.principal!, auditActor(req), id);
  }
  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('product:write')
  @ApiEmptyResponse()
  async remove(@Param('id') id: string, @Req() req: HttpRequest) {
    await this.catalog.action('PRODUCT_CATEGORY', id, 'delete', req.principal!, auditActor(req));
  }
  @Post(':id/restore')
  @HttpCode(200)
  @RequirePermissions('product:write')
  @ApiDataResponse(AdminProductCategoryDto)
  restore(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.catalog.action('PRODUCT_CATEGORY', id, 'restore', req.principal!, auditActor(req));
  }
}

@ApiTags('Product administration')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/products')
export class AdminProductsController {
  constructor(private readonly products: Products) {}
  @Get()
  @RequirePermissions('product:read')
  @ApiDataResponse(AdminProductDto, { page: true })
  list(@Query() q: AdminProductQueryDto) {
    return this.products.list(q);
  }
  @Put('sort')
  @HttpCode(204)
  @RequirePermissions('product:write')
  @ApiEmptyResponse()
  sort(@Body() input: ContentSortDto, @Req() req: HttpRequest) {
    return this.products.sort(input.items, auditActor(req));
  }
  @Get(':id')
  @RequirePermissions('product:read')
  @ApiDataResponse(AdminProductDto)
  detail(@Param('id') id: string) {
    return this.products.detail(id);
  }
  @Post()
  @RequirePermissions('product:write')
  @ApiDataResponse(AdminProductDto, { status: 201 })
  create(@Body() input: ProductInputDto, @Req() req: HttpRequest) {
    return this.products.save(input, req.principal!, auditActor(req));
  }
  @Patch(':id')
  @RequireAnyPermissions('product:write', 'product:content')
  @ApiDataResponse(AdminProductDto)
  update(@Param('id') id: string, @Body() input: ProductPatchDto, @Req() req: HttpRequest) {
    return this.products.save(input, req.principal!, auditActor(req), id);
  }
  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('product:write')
  @ApiEmptyResponse()
  async remove(@Param('id') id: string, @Req() req: HttpRequest) {
    await this.products.action(id, 'delete', req.principal!, auditActor(req));
  }
  @Post(':id/restore')
  @HttpCode(200)
  @RequirePermissions('product:write')
  @ApiDataResponse(AdminProductDto)
  restore(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.products.action(id, 'restore', req.principal!, auditActor(req));
  }
  @Post(':id/on-sale')
  @HttpCode(200)
  @RequirePermissions('product:write')
  @ApiDataResponse(AdminProductDto)
  onSale(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.products.action(id, 'on-sale', req.principal!, auditActor(req));
  }
  @Post(':id/off-sale')
  @HttpCode(200)
  @RequirePermissions('product:write')
  @ApiDataResponse(AdminProductDto)
  offSale(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.products.action(id, 'off-sale', req.principal!, auditActor(req));
  }
}

@ApiTags('Product SKUs and inventory')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1')
export class AdminProductSkusController {
  constructor(private readonly skus: ProductSkus) {}
  @Get('products/:productId/skus')
  @RequirePermissions('product:read')
  @ApiDataResponse(AdminProductSkuDto, { array: true })
  list(@Param('productId') id: string) {
    return this.skus.list(id);
  }
  @Post('products/:productId/skus')
  @RequirePermissions('product:write')
  @ApiDataResponse(AdminProductSkuDto, { status: 201 })
  create(
    @Param('productId') id: string,
    @Body() input: ProductSkuInputDto,
    @Req() req: HttpRequest,
  ) {
    return this.skus.save(id, input, auditActor(req));
  }
  @Patch('products/:productId/skus/:id')
  @RequirePermissions('product:write')
  @ApiDataResponse(AdminProductSkuDto)
  update(
    @Param('productId') productId: string,
    @Param('id') id: string,
    @Body() input: ProductSkuPatchDto,
    @Req() req: HttpRequest,
  ) {
    return this.skus.save(productId, input, auditActor(req), id);
  }
  @Delete('products/:productId/skus/:id')
  @HttpCode(204)
  @RequirePermissions('product:write')
  @ApiEmptyResponse()
  remove(@Param('productId') productId: string, @Param('id') id: string, @Req() req: HttpRequest) {
    return this.skus.remove(productId, id, auditActor(req));
  }
  @Post('product-skus/:id/stock-adjust')
  @ApiHeader({
    name: 'Idempotency-Key',
    required: false,
    description: 'UUID v4 identifying one stock adjustment',
  })
  @HttpCode(200)
  @RequirePermissions('inventory:adjust')
  @ApiDataResponse(StockResultDto)
  adjust(@Param('id') id: string, @Body() input: StockAdjustDto, @Req() req: HttpRequest) {
    return this.skus.adjust(id, input, auditActor(req), req.get('idempotency-key'));
  }
  @Get('inventory-logs')
  @RequirePermissions('product:read')
  @ApiDataResponse(InventoryLogDto, { page: true })
  logs(@Query() q: InventoryQueryDto) {
    return this.skus.logs(q);
  }
}
