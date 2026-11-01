import { Search } from '../../domain/search/search';
import { Controller, Get, Param, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { HttpRequest } from '../../common/http';
import { TaggedCache } from '../../common/redis-tools';
import { Settings } from '../../domain/site/settings';
import { PublicProducts } from '../../domain/products/products-public';
import { ProductQueryDto } from '../../domain/products/product.dto';
import {
  ProductCardDto,
  ProductDetailDto,
  ProductCategoryViewDto,
} from '../../domain/products/product-public.dto';
import { SiteQuery } from './site.controller';
@ApiTags('Products')
@Public()
@Controller('api/v1')
export class ProductsController {
  constructor(
    private readonly products: PublicProducts,
    private readonly settings: Settings,
    private readonly cache: TaggedCache,
    private readonly search: Search,
  ) {}
  private async cached<T>(
    path: string,
    q: object,
    req: HttpRequest,
    load: (lang: string) => Promise<T>,
  ) {
    const lang = await this.settings.language(req);
    if (req.principal) return load(lang);
    return this.cache.remember(
      path,
      q,
      lang,
      ['products', 'product-categories', 'site', 'fx', 'customer-services', 'search'],
      60,
      () => load(lang),
    );
  }
  @Get('product-categories')
  @ApiDataResponse(ProductCategoryViewDto, { array: true })
  categories(@Query() q: SiteQuery, @Req() req: HttpRequest) {
    return this.cached('/product-categories', q, req, (lang) => this.products.categories(lang));
  }
  @Get('products')
  @ApiDataResponse(ProductCardDto, { page: true })
  list(@Query() q: ProductQueryDto, @Req() req: HttpRequest) {
    return this.cached('/products', q, req, async (lang) =>
      this.products.list(
        q,
        lang,
        q.q ? await this.search.productIds({ ...q, q: q.q }, lang) : undefined,
      ),
    );
  }
  @Get('products/:slug')
  @ApiDataResponse(ProductDetailDto)
  detail(@Param('slug') slug: string, @Query() q: SiteQuery, @Req() req: HttpRequest) {
    return this.cached('/products/' + slug, q, req, (lang) => this.products.detail(slug, lang));
  }
}
