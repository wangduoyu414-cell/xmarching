import { ApiProperty } from '@nestjs/swagger';
export class HealthDto {
  @ApiProperty({ enum: ['ok', 'error'] }) status!: string;
  @ApiProperty({ enum: ['ok', 'error'] }) db!: string;
  @ApiProperty({ enum: ['ok', 'error'] }) redis!: string;
  @ApiProperty({ enum: ['ok', 'error'] }) search!: string;
  @ApiProperty({ enum: ['ok', 'error'] }) storage!: string;
}
export class SiteLocaleDto {
  @ApiProperty() code!: string;
  @ApiProperty() nativeName!: string;
  @ApiProperty() englishName!: string;
  @ApiProperty({ enum: ['LTR', 'RTL'] }) direction!: string;
  @ApiProperty() defaultCurrency!: string;
}
export class SiteCurrencyDto {
  @ApiProperty() code!: string;
  @ApiProperty() symbol!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: 'integer' }) exponent!: number;
}
export class SiteShopDto {
  @ApiProperty({ enum: ['CONTACT_ONLY', 'OFFLINE_CONFIRM', 'ONLINE_PAYMENT'] }) orderMode!: string;
}
export class SiteP0Dto {
  @ApiProperty() name!: string;
  @ApiProperty() defaultLocale!: string;
  @ApiProperty({ type: [SiteLocaleDto] }) locales!: SiteLocaleDto[];
  @ApiProperty({ type: [SiteCurrencyDto] }) currencies!: SiteCurrencyDto[];
  @ApiProperty({ type: 'object', additionalProperties: { type: 'boolean' } }) features!: Record<
    string,
    boolean
  >;
  @ApiProperty({ type: SiteShopDto }) shop!: SiteShopDto;
}
