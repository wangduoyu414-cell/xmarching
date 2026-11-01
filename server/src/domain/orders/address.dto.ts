import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDefined,
  IsString,
  Length,
  Matches,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { PhoneDto } from '../auth/user.dto';
export class AddressInputDto {
  @ApiProperty() @IsString() @Length(1, 50) receiverName!: string;
  @ApiProperty({ type: PhoneDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => PhoneDto)
  phone!: PhoneDto;
  @ApiProperty() @Matches(/^[A-Z]{2}$/) country!: string;
  @ApiProperty() @IsString() @MaxLength(50) province!: string;
  @ApiProperty() @IsString() @Length(1, 50) city!: string;
  @ApiPropertyOptional()
  @ValidateIf((_o, v) => v !== undefined)
  @IsString()
  @MaxLength(50)
  district?: string;
  @ApiProperty() @IsString() @Length(1, 200) addressLine!: string;
  @ApiPropertyOptional()
  @ValidateIf((_o, v) => v !== undefined)
  @IsString()
  @MaxLength(20)
  postcode?: string;
  @ApiPropertyOptional({ type: Boolean, default: false })
  @ValidateIf((_o, v) => v !== undefined)
  @IsBoolean()
  isDefault?: boolean;
}
export class AddressPatchDto extends PartialType(AddressInputDto, { skipNullProperties: false }) {}
export class AddressViewDto extends AddressInputDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: Boolean }) isDefault = false;
}
