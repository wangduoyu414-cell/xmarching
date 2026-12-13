import { Transform } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Length,
  Matches,
  ArrayUnique,
  MaxLength,
  IsDateString,
  IsBoolean,
} from 'class-validator';
import { PaginationDto } from '../../common/pagination';
export class LoginDto {
  @ApiProperty() @IsString() @Length(4, 50) @Matches(/^[A-Za-z0-9_]+$/) username!: string;
  @ApiProperty() @IsString() @Length(1, 64) password!: string;
  @ApiProperty({ maxLength: 2048 }) @IsString() @Length(1, 2048) captchaTicket!: string;
}
export class MfaDto {
  @ApiProperty() @IsString() @Length(32, 200) mfaTicket!: string;
  @ApiProperty() @Matches(/^\d{6}$/) code!: string;
}
export class CodeDto {
  @ApiProperty() @Matches(/^\d{6}$/) code!: string;
}
export class PasswordDto {
  @ApiProperty() @IsString() @Length(1, 64) oldPassword!: string;
  @ApiProperty() @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)[\s\S]{10,64}$/) newPassword!: string;
}
export class AdminCreateDto {
  @ApiProperty() @Matches(/^[A-Za-z0-9_]{4,50}$/) username!: string;
  @ApiProperty() @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)[\s\S]{10,64}$/) password!: string;
  @ApiProperty() @IsString() @Length(1, 50) displayName!: string;
  @ApiPropertyOptional() @IsOptional() @IsEmail() @MaxLength(254) email?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) phone?: string;
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayUnique()
  @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/, { each: true })
  roleIds!: string[];
}
export class AdminUpdateDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(1, 50) displayName?: string;
  @ApiPropertyOptional() @IsOptional() @IsEmail() @MaxLength(254) email?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) phone?: string;
  @ApiPropertyOptional({ enum: ['ACTIVE', 'DISABLED'] })
  @IsOptional()
  @IsIn(['ACTIVE', 'DISABLED'])
  status?: 'ACTIVE' | 'DISABLED';
  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/, { each: true })
  roleIds?: string[];
}
export class AdminQueryDto extends PaginationDto {
  @ApiPropertyOptional({ type: Boolean, default: false })
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean()
  deleted = false;
  @ApiPropertyOptional() @IsOptional() @IsIn(['ACTIVE', 'DISABLED']) status?: 'ACTIVE' | 'DISABLED';
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(40) roleCode?: string;
}
export class RoleCreateDto {
  @ApiProperty() @Matches(/^[A-Z][A-Z0-9_]{2,39}$/) code!: string;
  @ApiProperty() @IsString() @Length(1, 50) name!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) description?: string;
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  permissions!: string[];
}
export class RoleUpdateDto {
  @ApiPropertyOptional({
    type: [String],
    description: 'Original grants when confirming a permission change',
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  expectedPermissions?: string[];
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(1, 50) name?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) description?: string;
  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  permissions?: string[];
}
export class AuditQueryDto extends PaginationDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(26) adminId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(60) action?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(40) resourceType?: string;
  @ApiPropertyOptional({ maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  resourceId?: string;
  @ApiPropertyOptional({
    description:
      'Inclusive start: YYYY-MM-DD at 00:00 Asia/Shanghai, or an ISO timestamp with timezone.',
  })
  @IsOptional()
  @IsDateString({ strict: true })
  from?: string;
  @ApiPropertyOptional({
    description:
      'Inclusive end: the whole YYYY-MM-DD in Asia/Shanghai, or an exact ISO timestamp with timezone.',
  })
  @IsOptional()
  @IsDateString({ strict: true })
  to?: string;
}
