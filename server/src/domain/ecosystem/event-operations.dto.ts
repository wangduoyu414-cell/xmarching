import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
export class EventOperationsInputDto {
  @ApiProperty({ enum: ['OFF', 'RTC', 'CDN'] }) @IsIn(['OFF', 'RTC', 'CDN']) mode!:
    'OFF' | 'RTC' | 'CDN';
  @ApiPropertyOptional({ type: 'string', nullable: true, maxLength: 26 })
  @IsOptional()
  @IsString()
  @MaxLength(26)
  liveSessionId?: string | null;
  @ApiPropertyOptional({ type: 'string', nullable: true, maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  cdnUrl?: string | null;
  @ApiPropertyOptional({ type: 'string', nullable: true, maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  fallbackUrl?: string | null;
  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'string' },
    description: 'Public multilingual notice; never include staff contacts.',
  })
  @IsObject()
  notice!: Record<string, string>;
  @ApiProperty({
    type: 'string',
    maxLength: 4000,
    description: 'Private duty lead, escalation contact and instructions.',
  })
  @IsString()
  @MaxLength(4000)
  escalation!: string;
  @ApiProperty({ type: 'integer', minimum: 0 }) @IsInt() @Min(0) version!: number;
  @ApiProperty({ type: 'string', minLength: 1, maxLength: 500 })
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  reason!: string;
}
export class EventOperationsDto {
  @ApiProperty({ type: 'string' }) id!: string;
  @ApiProperty({ type: 'string' }) eventId!: string;
  @ApiProperty({ type: 'string' }) eventName!: string;
  @ApiProperty({ enum: ['OFF', 'RTC', 'CDN'] }) mode!: 'OFF' | 'RTC' | 'CDN';
  @ApiProperty({ type: 'string', nullable: true }) liveSessionId!: string | null;
  @ApiProperty({ type: 'string', nullable: true }) cdnUrl!: string | null;
  @ApiProperty({ type: 'string', nullable: true }) fallbackUrl!: string | null;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) notice!: Record<
    string,
    string
  >;
  @ApiProperty({ type: 'string' }) escalation!: string;
  @ApiProperty({ type: 'integer' }) version!: number;
}
export class EventDutyPreparationDto {
  @ApiProperty({ type: 'string' }) eventId!: string;
  @ApiProperty({ type: 'string', isArray: true }) taskIds!: string[];
}
export class EventDutyImpactItemDto {
  @ApiProperty() duty!: string;
  @ApiProperty() title!: string;
  @ApiProperty({ type: String, nullable: true }) taskId!: string | null;
  @ApiProperty({ type: Number, nullable: true }) taskVersion!: number | null;
  @ApiProperty() status!: string;
  @ApiProperty({ type: String, nullable: true }) assigneeAdminId!: string | null;
  @ApiProperty({ type: String, nullable: true }) assigneeName!: string | null;
  @ApiProperty() assigneeActive!: boolean;
  @ApiProperty({ type: String, nullable: true }) currentDueAt!: string | null;
  @ApiProperty() expectedDueAt!: string;
  @ApiProperty() deadlineChanged!: boolean;
}
export class EventDutyImpactDto {
  @ApiProperty() eventId!: string;
  @ApiProperty({ type: 'integer' }) eventVersion!: number;
  @ApiProperty() startAt!: string;
  @ApiProperty() endAt!: string;
  @ApiProperty() timezone!: string;
  @ApiProperty({ type: [EventDutyImpactItemDto] }) duties!: EventDutyImpactItemDto[];
}
export class EventBroadcastDto {
  @ApiProperty({ type: 'string' }) eventId!: string;
  @ApiProperty({ enum: ['UPCOMING', 'ONGOING', 'ENDED'] }) phase!: 'UPCOMING' | 'ONGOING' | 'ENDED';
  @ApiProperty({ enum: ['OFF', 'RTC', 'CDN'] }) mode!: 'OFF' | 'RTC' | 'CDN';
  @ApiProperty({ type: 'string' }) notice!: string;
  @ApiProperty({ type: 'boolean' }) requiresLogin!: boolean;
  @ApiProperty({ enum: ['NONE', 'MOCK', 'TRTC', 'CDN'] }) provider!:
    'NONE' | 'MOCK' | 'TRTC' | 'CDN';
  @ApiPropertyOptional({ type: 'string' }) liveSessionId?: string;
  @ApiPropertyOptional({ type: 'string' }) url?: string;
  @ApiPropertyOptional({ type: 'string' }) fallbackUrl?: string;
  @ApiProperty({ type: 'integer' }) version!: number;
}
