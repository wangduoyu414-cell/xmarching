import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PaginationDto } from '../../common/pagination';

export const driveFormats = [
  'dots',
  'drill',
  'mscz',
  'mscx',
  'mxl',
  'musicxml',
  'mid',
  'midi',
  'sib',
  'musx',
  'zip',
] as const;
export class DriveVersionDto {
  @ApiProperty({ type: 'integer', minimum: 0 }) @IsInt() @Min(0) version!: number;
}
export class DriveLevelDto {
  @ApiProperty() @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/) levelId!: string;
  @ApiProperty({ type: 'integer' }) @IsInt() @Min(1) @Max(1048576) sizeMiB!: number;
}
export class DrivePackDto {
  @ApiProperty() @IsString() @Length(1, 60) @Matches(/\S/) name!: string;
  @ApiProperty({ type: 'integer' }) @IsInt() @Min(1) @Max(1048576) sizeMiB!: number;
  @ApiProperty({ type: 'integer' }) @IsInt() @Min(1) @Max(3660) days!: number;
  @ApiProperty({ type: 'integer' }) @IsInt() @Min(1) @Max(10000000) amount!: number;
}
export class DriveSettingsDto extends DriveVersionDto {
  @ApiProperty() @IsBoolean() enabled!: boolean;
  @ApiProperty() @IsBoolean() salesEnabled!: boolean;
  @ApiProperty({ type: 'integer' }) @IsInt() @Min(1) @Max(1048576) baseMiB!: number;
  @ApiProperty({ type: 'integer' }) @IsInt() @Min(1) @Max(1048576) memberMiB!: number;
  @ApiProperty({ type: 'integer' }) @IsInt() @Min(1) @Max(512) maxFileMiB!: number;
  @ApiProperty({ enum: driveFormats, isArray: true })
  @IsArray()
  @ArrayUnique()
  @ArrayMinSize(1)
  @IsIn(driveFormats, { each: true })
  formats!: string[];
  @ApiProperty({ type: [DriveLevelDto] })
  @IsArray()
  @ArrayUnique((l?: DriveLevelDto) => l?.levelId)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => DriveLevelDto)
  levels!: DriveLevelDto[];
  @ApiProperty({ type: [DrivePackDto] })
  @IsArray()
  @ArrayMaxSize(8)
  @ValidateNested({ each: true })
  @Type(() => DrivePackDto)
  packs!: DrivePackDto[];
}
export class DriveLevelNameDto {
  @ApiProperty() levelId!: string;
  @ApiProperty() name!: string;
}
export class DriveAdminDto {
  @ApiPropertyOptional() trial?: boolean;
  @ApiProperty() settings!: DriveSettingsDto;
  @ApiProperty({ type: [DriveLevelNameDto] }) levels!: DriveLevelNameDto[];
  @ApiProperty({ type: [String] }) supportedFormats!: string[];
  @ApiProperty({ type: 'integer' }) usedBytes!: number;
  @ApiProperty({ type: 'integer' }) fileCount!: number;
}
export class DriveQueryDto extends PaginationDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(160) q?: string;
}
export class DriveUploadDto {
  @ApiProperty() @IsString() @Length(1, 160) name!: string;
  @ApiProperty({ type: 'integer' }) @IsInt() @Min(1) @Max(536870912) size!: number;
}
export class DriveRenameDto extends DriveVersionDto {
  @ApiProperty() @IsString() @Length(1, 160) name!: string;
}
export class DriveCheckoutDto extends DriveVersionDto {
  @ApiProperty({ type: 'integer' }) @IsInt() @Min(0) @Max(7) packIndex!: number;
  @ApiProperty({ type: 'integer' }) @IsInt() @Min(1) expectedAmount!: number;
}
export class DriveFileDto extends DriveVersionDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: 'integer' }) size!: number;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
  @ApiProperty({ enum: ['READY', 'PENDING', 'REMOVED'] }) status!: string;
}
export class DriveViewDto extends DriveVersionDto {
  @ApiPropertyOptional() trialFileAccess?: boolean;
  @ApiProperty() enabled!: boolean;
  @ApiProperty({ type: [String] }) formats!: string[];
  @ApiProperty({ type: 'integer' }) maxFileMiB!: number;
  @ApiProperty({ type: 'integer' }) baseMiB!: number;
  @ApiProperty({ type: String, nullable: true }) memberLevel!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) memberUntil!: Date | null;
  @ApiProperty({ type: 'integer' }) extraMiB!: number;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) nextExpiry!: Date | null;
  @ApiProperty({ type: 'integer' }) usedBytes!: number;
  @ApiProperty({ type: 'integer' }) reservedBytes!: number;
  @ApiProperty({ type: [DriveFileDto] }) items!: DriveFileDto[];
  @ApiProperty({ type: 'integer' }) total!: number;
  @ApiProperty({ type: [DrivePackDto] }) packs!: DrivePackDto[];
  @ApiProperty({ type: [String] }) methods!: string[];
  @ApiProperty() simulation!: boolean;
  @ApiProperty() saleState!: string;
}
export class DriveOrderDto {
  @ApiProperty() id!: string;
  @ApiProperty() packName!: string;
  @ApiProperty({ type: 'integer' }) sizeMiB!: number;
  @ApiProperty({ type: 'integer' }) days!: number;
  @ApiProperty({ type: 'integer', nullable: true }) amount!: number | null;
  @ApiProperty({ enum: ['AWAITING_PAYMENT', 'CANCELLED', 'PAID', 'REFUNDED', 'EXPIRED'] })
  status!: string;
  @ApiProperty({ type: String, format: 'date-time' }) paymentDeadlineAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) expiresAt!: Date | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) paidAt!: Date | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) refundedAt!: Date | null;
}
export class DriveOrdersDto {
  @ApiProperty({ type: [DriveOrderDto] }) items!: DriveOrderDto[];
  @ApiProperty({ type: 'integer' }) total!: number;
}
