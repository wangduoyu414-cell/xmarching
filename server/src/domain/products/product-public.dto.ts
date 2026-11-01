import { ApiProperty } from '@nestjs/swagger';
import { I18nInfoDto, PriceViewDto, SeoViewDto } from '../content/shared.dto';
import { ImageDto } from '../auth/user-response.dto';
import { CustomerServiceItemDto } from '../content/customer-services.dto';
export class ProductCategoryRefDto {
  @ApiProperty() id!: string;
  @ApiProperty() slug!: string;
  @ApiProperty() name!: string;
}
export class ProductCategoryViewDto extends ProductCategoryRefDto {
  @ApiProperty({ type: 'integer' }) productCount!: number;
}
export class ProductCardDto extends I18nInfoDto {
  @ApiProperty() id!: string;
  @ApiProperty() slug!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: ImageDto, nullable: true }) cover!: ImageDto | null;
  @ApiProperty({ type: PriceViewDto }) price!: PriceViewDto;
  @ApiProperty() hasMultiplePrices!: boolean;
  @ApiProperty({ type: 'array', items: { type: 'string', enum: ['NEW', 'LIMITED', 'HOT'] } })
  badges!: string[];
  @ApiProperty() inStock!: boolean;
  @ApiProperty({ type: ProductCategoryRefDto }) category!: ProductCategoryRefDto;
}
export class ProductSpecValueViewDto {
  @ApiProperty() code!: string;
  @ApiProperty() name!: string;
}
export class ProductSpecViewDto extends ProductSpecValueViewDto {
  @ApiProperty({ type: [ProductSpecValueViewDto] }) values!: ProductSpecValueViewDto[];
}
export class ProductSkuViewDto {
  @ApiProperty() id!: string;
  @ApiProperty() skuCode!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) specValues!: Record<
    string,
    string
  >;
  @ApiProperty({ type: PriceViewDto }) price!: PriceViewDto;
  @ApiProperty({ type: 'integer' }) stock!: number;
  @ApiProperty() available!: boolean;
}
export class ProductDetailDto extends ProductCardDto {
  @ApiProperty() subtitle!: string;
  @ApiProperty({ type: [ImageDto] }) images!: ImageDto[];
  @ApiProperty() description!: string;
  @ApiProperty({ type: [ProductSpecViewDto] }) specs!: ProductSpecViewDto[];
  @ApiProperty({ type: [ProductSkuViewDto] }) skus!: ProductSkuViewDto[];
  @ApiProperty({ enum: ['CONTACT_ONLY', 'OFFLINE_CONFIRM', 'ONLINE_PAYMENT'] }) orderMode!: string;
  @ApiProperty({ type: [CustomerServiceItemDto] }) customerServices!: CustomerServiceItemDto[];
  @ApiProperty({ type: SeoViewDto }) seo!: SeoViewDto;
  @ApiProperty({ type: [String] }) availableLocales!: string[];
}
