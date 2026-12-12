import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PaginationDto } from '../../common/pagination';
import { PlanRecordDto } from '../ecosystem/shared.dto';
export class CloudTrackCreateDto {
  @ApiPropertyOptional({ type: 'integer', minimum: -5000, maximum: 5000 })
  @IsOptional()
  @IsInt()
  @Min(-5000)
  @Max(5000)
  suggestedOffsetMs?: number;
  @ApiProperty() @IsString() @Matches(/^[A-Z0-9]{26}$/) challengeId!: string;
  @ApiProperty() @IsString() @Matches(/^[A-Z0-9]{26}$/) fileId!: string;
  @ApiProperty({
    description:
      'Confirms the contributor has permission to submit this recording for the private group mix.',
  })
  @IsBoolean()
  rightsConfirmed!: boolean;
  @ApiPropertyOptional({ maxLength: 200 }) @IsOptional() @IsString() @MaxLength(200) note?: string;
}
export class CloudTrackPatchDto {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
  @ApiPropertyOptional({ enum: ['SELECTED', 'REJECTED'] })
  @IsOptional()
  @IsIn(['SELECTED', 'REJECTED'])
  status?: string;
  @ApiPropertyOptional({
    type: 'integer',
    minimum: -5000,
    maximum: 5000,
    description: 'Positive delays the recording; negative trims its start.',
  })
  @IsOptional()
  @IsInt()
  @Min(-5000)
  @Max(5000)
  offsetMs?: number;
  @ApiPropertyOptional({ minimum: 0, maximum: 2 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(2)
  gain?: number;
}
export class CloudVersionDto {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}
export class CloudMixCreateDto {
  @ApiProperty() @IsString() @Matches(/^[A-Z0-9]{26}$/) challengeId!: string;
  @ApiProperty({
    type: 'integer',
    minimum: 1,
    maximum: 120,
    description: 'Also bounded by the effective cloud-band policy.',
  })
  @IsInt()
  @Min(1)
  @Max(120)
  durationSeconds!: number;
}
export class CloudQueryDto extends PaginationDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @Matches(/^[A-Z0-9]{26}$/) challengeId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) lang?: string;
}
export class CloudTrackDto extends PlanRecordDto {
  @ApiPropertyOptional({ type: 'integer', minimum: -5000, maximum: 5000 })
  suggestedOffsetMs?: number;
  @ApiProperty() challengeId!: string;
  @ApiProperty() challengeTitle!: string;
  @ApiProperty() displayName!: string;
  @ApiProperty() note!: string;
  @ApiProperty({ enum: ['SUBMITTED', 'SELECTED', 'REJECTED', 'WITHDRAWN'] }) status!: string;
  @ApiProperty({ type: 'integer' }) offsetMs!: number;
  @ApiProperty() gain!: number;
  @ApiProperty({ format: 'date-time' }) retainUntil!: string;
  @ApiProperty() canWithdraw!: boolean;
}
export class CloudMixDto extends PlanRecordDto {
  @ApiProperty() challengeId!: string;
  @ApiProperty() challengeTitle!: string;
  @ApiProperty({ enum: ['QUEUED', 'RUNNING', 'READY', 'FAILED', 'CANCELLED'] }) status!: string;
  @ApiProperty({ type: 'integer' }) trackCount!: number;
  @ApiProperty({ type: 'integer' }) durationSeconds!: number;
  @ApiProperty({ type: String, nullable: true }) errorCode!: string | null;
  @ApiProperty({ format: 'date-time' }) retainUntil!: string;
}
export class CloudAccessDto {
  @ApiProperty() canManage!: boolean;
  @ApiProperty() canSubmit!: boolean;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 120 }) maxDurationSeconds!: number;
  @ApiProperty({ type: 'integer' }) maxTracks!: number;
  @ApiPropertyOptional({ type: 'integer' }) selectedCount?: number;
  @ApiProperty({
    description:
      'Can open the private mix list. Contributors only receive their own completed mixes.',
  })
  canViewMixes!: boolean;
}
