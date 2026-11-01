import { ApiProperty, ApiPropertyOptional, PartialType, OmitType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  AdminContentDto,
  ContentFileRefDto,
  PublicContentQueryDto,
  SeoInputDto,
} from '../content/shared.dto';
import { CatalogInputDto, CatalogQueryDto, EnabledCatalogQueryDto } from '../content/catalog.dto';
import { PaginationDto } from '../../common/pagination';
export class ProductCategoryInputDto extends CatalogInputDto {
  @ApiProperty() @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/) @Length(3, 80) slug!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  name!: Record<string, string>;
  @ApiProperty() @IsBoolean() enabled!: boolean;
}
export class ProductCategoryPatchDto extends PartialType(ProductCategoryInputDto, {
  skipNullProperties: false,
}) {
  @ApiProperty({ type: 'integer' }) @IsInt() @Min(0) version!: number;
}
export class ProductCategoryQueryDto extends EnabledCatalogQueryDto {}
export class AdminProductCategoryDto extends AdminContentDto {
  @ApiProperty() slug!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) name!: Record<
    string,
    string
  >;
  @ApiProperty() enabled!: boolean;
}
export class ProductSpecValueDto {
  @ApiProperty() @Matches(/^[A-Za-z0-9_-]{1,30}$/) code!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  name!: Record<string, string>;
}
export class ProductSpecDto {
  @ApiProperty() @Matches(/^[A-Za-z0-9_-]{1,30}$/) code!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  name!: Record<string, string>;
  @ApiProperty({ type: [ProductSpecValueDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ArrayUnique((v: ProductSpecValueDto) =>
    typeof v.code === 'string' ? v.code.toUpperCase() : v.code,
  )
  @ValidateNested({ each: true })
  @Type(() => ProductSpecValueDto)
  values!: ProductSpecValueDto[];
}
export const BADGES = ['NEW', 'LIMITED', 'HOT'] as const;
export class ProductInputDto extends CatalogInputDto {
  @ApiProperty() @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/) @Length(3, 80) slug!: string;
  @ApiProperty() @IsString() @Length(26, 26) categoryId!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  name!: Record<string, string>;
  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'string' }, nullable: true })
  @IsOptional()
  @IsObject()
  subtitle?: Record<string, string> | null;
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ArrayUnique()
  @IsString({ each: true })
  @Length(26, 26, { each: true })
  images!: string[];
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  description!: Record<string, string>;
  @ApiProperty({ type: 'array', items: { type: 'string', enum: [...BADGES] } })
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(3)
  @IsIn(BADGES, { each: true })
  badges!: (typeof BADGES)[number][];
  @ApiProperty({ type: [ProductSpecDto] })
  @IsArray()
  @ArrayMaxSize(3)
  @ArrayUnique((s: ProductSpecDto) => (typeof s.code === 'string' ? s.code.toUpperCase() : s.code))
  @ValidateNested({ each: true })
  @Type(() => ProductSpecDto)
  specs!: ProductSpecDto[];
  @ApiProperty({ type: SeoInputDto })
  @IsObject()
  @ValidateNested()
  @Type(() => SeoInputDto)
  seo!: SeoInputDto;
}
export class ProductPatchDto extends PartialType(ProductInputDto, { skipNullProperties: false }) {
  @ApiProperty({ type: 'integer' }) @IsInt() @Min(0) version!: number;
}
export class AdminProductDto extends AdminContentDto {
  @ApiProperty() slug!: string;
  @ApiProperty() categoryId!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) name!: Record<
    string,
    string
  >;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' }, nullable: true })
  subtitle!: Record<string, string> | null;
  @ApiProperty({ type: [ContentFileRefDto] }) images!: ContentFileRefDto[];
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) description!: Record<
    string,
    string
  >;
  @ApiProperty({ type: 'array', items: { type: 'string', enum: [...BADGES] } }) badges!: string[];
  @ApiProperty({ type: [ProductSpecDto] }) specs!: ProductSpecDto[];
  @ApiProperty({ enum: ['DRAFT', 'ON_SALE', 'OFF_SALE'] }) status!: string;
  @ApiProperty({ type: 'integer' }) minPriceBase!: number;
  @ApiProperty({ type: 'integer' }) salesCount!: number;
  @ApiProperty({ type: SeoInputDto }) seo!: SeoInputDto;
}
export class ProductSkuInputDto {
  @ApiProperty() @Matches(/^[A-Za-z0-9_-]{1,50}$/) skuCode!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  specValues!: Record<string, string>;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  @Max(2147483647)
  priceBase!: number;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'integer', minimum: 0 } })
  @IsObject()
  priceOverrides!: Record<string, number>;
  @ApiProperty() @IsBoolean() enabled!: boolean;
  @ApiPropertyOptional({ type: 'integer', default: 0 })
  @ValidateIf((_o, v) => v !== undefined)
  @IsInt()
  sort?: number;
}
export class ProductSkuPatchDto extends PartialType(ProductSkuInputDto, {
  skipNullProperties: false,
}) {
  @ApiProperty({ type: 'integer' }) @IsInt() @Min(0) version!: number;
}
export class AdminProductSkuDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
  @ApiProperty() productId!: string;
  @ApiProperty() skuCode!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) specValues!: Record<
    string,
    string
  >;
  @ApiProperty() specKey!: string;
  @ApiProperty({ type: 'integer' }) priceBase!: number;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'integer' } })
  priceOverrides!: Record<string, number>;
  @ApiProperty({ type: 'integer' }) stock!: number;
  @ApiProperty() enabled!: boolean;
  @ApiProperty({ type: 'integer' }) sort!: number;
  @ApiProperty({ type: 'integer' }) version!: number;
}
export class AdminProductQueryDto extends CatalogQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(26, 26) categoryId?: string;
  @ApiPropertyOptional({ enum: ['DRAFT', 'ON_SALE', 'OFF_SALE'] })
  @IsOptional()
  @IsIn(['DRAFT', 'ON_SALE', 'OFF_SALE'])
  status?: 'DRAFT' | 'ON_SALE' | 'OFF_SALE';
  @ApiPropertyOptional({ enum: [...BADGES] })
  @IsOptional()
  @IsIn(BADGES)
  badge?: (typeof BADGES)[number];
  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean()
  lowStock?: boolean;
}
export class ProductQueryDto extends OmitType(PublicContentQueryDto, ['sort'] as const) {
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(3, 80) category?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(1, 100)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  q?: string;
  @ApiPropertyOptional({ enum: ['newest', 'price_asc', 'price_desc', 'sales'], default: 'newest' })
  @IsIn(['newest', 'price_asc', 'price_desc', 'sales'])
  sort: 'newest' | 'price_asc' | 'price_desc' | 'sales' = 'newest';
}
export class StockAdjustDto {
  @ApiProperty({ type: 'integer' }) @IsInt() @Min(-2147483647) @Max(2147483647) delta!: number;
  @ApiProperty() @IsString() @Length(1, 200) remark!: string;
}
export class StockResultDto {
  @ApiProperty({ type: 'integer' }) stock!: number;
}
export const INVENTORY_REASONS = [
  'ADMIN_ADJUST',
  'ORDER_CONFIRM',
  'ORDER_CANCEL',
  'ORDER_REFUND_RESTOCK',
] as const;
export class InventoryQueryDto extends PaginationDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(26, 26) skuId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(26, 26) productId?: string;
  @ApiPropertyOptional({ enum: INVENTORY_REASONS })
  @IsOptional()
  @IsIn(INVENTORY_REASONS)
  reason?: (typeof INVENTORY_REASONS)[number];
}
export class InventoryLogDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
  @ApiProperty() skuId!: string;
  @ApiProperty({ type: 'integer' }) delta!: number;
  @ApiProperty({ type: 'integer' }) stockAfter!: number;
  @ApiProperty({ enum: INVENTORY_REASONS }) reason!: string;
  @ApiProperty({ type: String, nullable: true }) refType!: string | null;
  @ApiProperty({ type: String, nullable: true }) refId!: string | null;
  @ApiProperty({ type: String, nullable: true }) adminId!: string | null;
  @ApiProperty({ type: String, nullable: true }) remark!: string | null;
}
