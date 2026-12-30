import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsISO8601,
  IsObject,
  IsOptional,
  IsString,
  Length,
  ValidateIf,
} from 'class-validator';
import { ContentFileRefDto } from '../content/shared.dto';
export class ScheduleInputDto {
  @ApiProperty({ format: 'date-time' }) @IsISO8601({ strict: true }) startAt!: string;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  @IsOptional()
  @IsISO8601({ strict: true })
  endAt?: string | null;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  title!: Record<string, string>;
  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'string' }, nullable: true })
  @IsOptional()
  @IsObject()
  description?: Record<string, string> | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @Length(26, 26)
  teamId?: string | null;
  @ApiPropertyOptional({ type: 'integer', default: 0 })
  @ValidateIf((_o, v) => v !== undefined)
  @IsInt()
  sort?: number;
}
export class SchedulePatchDto extends PartialType(ScheduleInputDto, {
  skipNullProperties: false,
}) {
  @ApiPropertyOptional({ type: String, format: 'date-time' })
  @ValidateIf((_o, v) => v !== undefined)
  @IsISO8601({ strict: true })
  expectedUpdatedAt?: string;
}
export class AdminScheduleDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
  @ApiProperty() eventId!: string;
  @ApiProperty({ type: String, format: 'date-time' }) startAt!: Date;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) endAt!: Date | null;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) title!: Record<
    string,
    string
  >;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' }, nullable: true })
  description!: Record<string, string> | null;
  @ApiProperty({ type: String, nullable: true }) teamId!: string | null;
  @ApiProperty({ type: 'integer' }) sort!: number;
}
export class EventMediaInputDto {
  @ApiProperty({ enum: ['PHOTO', 'DOCUMENT'] }) @IsIn(['PHOTO', 'DOCUMENT']) type!:
    'PHOTO' | 'DOCUMENT';
  @ApiProperty() @IsString() @Length(26, 26) fileId!: string;
  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'string' }, nullable: true })
  @IsOptional()
  @IsObject()
  caption?: Record<string, string> | null;
  @ApiPropertyOptional({ type: 'integer', default: 0 })
  @ValidateIf((_o, v) => v !== undefined)
  @IsInt()
  sort?: number;
}
export class EventMediaPatchDto extends PartialType(EventMediaInputDto, {
  skipNullProperties: false,
}) {}
export class AdminEventMediaDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
  @ApiProperty() eventId!: string;
  @ApiProperty({ enum: ['PHOTO', 'DOCUMENT'] }) type!: string;
  @ApiProperty({ type: ContentFileRefDto }) fileId!: ContentFileRefDto;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' }, nullable: true })
  caption!: Record<string, string> | null;
  @ApiProperty({ type: 'integer' }) sort!: number;
}
