import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  IsArray,
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsString,
  MaxLength,
  MinLength,
  IsInt,
  Min,
  Max,
  IsIn,
  IsDateString,
  IsBoolean,
  Equals,
  IsOptional,
} from 'class-validator';
import { PlanRecordDto, PlanVersionDto, PlanListQueryDto } from './shared.dto';
export class ElectionInputDto {
  @ApiProperty() @IsString() @MaxLength(200) slug!: string;
  @ApiProperty({ minimum: 1900, maximum: 2200 }) @IsInt() @Min(1900) @Max(2200) year!: number;
  @ApiProperty() @IsString() @MaxLength(200) @MinLength(1) title!: string;
  @ApiProperty() @IsString() @MaxLength(20000) @MinLength(1) rules!: string;
  @ApiProperty({ type: String, isArray: true })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ArrayUnique()
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  @MinLength(1, { each: true })
  categories!: string[];
  @ApiProperty({ type: String, isArray: true })
  @IsArray()
  @ArrayMaxSize(20)
  @ArrayUnique()
  @IsString({ each: true })
  @MaxLength(26, { each: true })
  committeePersonIds!: string[];
  @ApiProperty({ format: 'date-time' }) @IsDateString() nominationClosesAt!: string;
  @ApiProperty({ format: 'date-time' }) @IsDateString() reviewClosesAt!: string;
  @ApiPropertyOptional({ minimum: 1, maximum: 10, default: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10)
  minCommittee?: number;
  @ApiPropertyOptional({ minimum: 1, maximum: 10, default: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10)
  minPeers?: number;
}
export class ElectionPatchDto extends PartialType(ElectionInputDto) {
  @ApiProperty() @IsInt() @Min(1) version!: number;
}
export class ElectionStatusDto extends PlanVersionDto {
  @ApiProperty({ enum: ['NOMINATING', 'REVIEW', 'PUBLISHED', 'OFFLINE'] })
  @IsIn(['NOMINATING', 'REVIEW', 'PUBLISHED', 'OFFLINE'])
  status!: string;
}
export class ElectionDto extends PlanRecordDto {
  @ApiProperty() slug!: string;
  @ApiProperty() year!: number;
  @ApiProperty() title!: string;
  @ApiProperty() rules!: string;
  @ApiProperty({ type: String, isArray: true }) categories!: string[];
  @ApiProperty({ type: String, isArray: true }) committeePersonIds!: string[];
  @ApiProperty({ format: 'date-time' }) nominationClosesAt!: string;
  @ApiProperty({ format: 'date-time' }) reviewClosesAt!: string;
  @ApiProperty() minCommittee!: number;
  @ApiProperty() minPeers!: number;
  @ApiProperty({ enum: ['DRAFT', 'NOMINATING', 'REVIEW', 'PUBLISHED', 'OFFLINE'] }) status!: string;
  @ApiProperty({ enum: [true] }) freeParticipation!: boolean;
}
export class ElectionNominateDto {
  @ApiProperty() @IsString() @MaxLength(100) @MinLength(1) category!: string;
  @ApiProperty({ enum: ['TEAM', 'SHOW', 'PERSON', 'ORG'] })
  @IsIn(['TEAM', 'SHOW', 'PERSON', 'ORG'])
  targetType!: string;
  @ApiProperty() @IsString() @MaxLength(26) targetId!: string;
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(4000) reason!: string;
}
export class ElectionNominationDecisionDto extends PlanVersionDto {
  @ApiProperty({ enum: ['ACCEPTED', 'REJECTED', 'WINNER'] })
  @IsIn(['ACCEPTED', 'REJECTED', 'WINNER'])
  status!: string;
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(4000) citation!: string;
}
export class ElectionReviewInputDto {
  @ApiProperty({ enum: ['RECOMMEND', 'NOT_RECOMMEND', 'ABSTAIN'] })
  @IsIn(['RECOMMEND', 'NOT_RECOMMEND', 'ABSTAIN'])
  decision!: string;
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(4000) comment!: string;
  @ApiProperty({
    enum: [true],
    description: '本人已核对利益关系且无应回避关系；有冲突请勿提交评议。',
  })
  @IsBoolean()
  @Equals(true)
  noConflict!: boolean;
}
export class ElectionReviewDto extends PlanRecordDto {
  @ApiProperty() nominationId!: string;
  @ApiPropertyOptional() reviewerId?: string;
  @ApiProperty({ enum: ['COMMITTEE', 'PEER'] }) role!: string;
  @ApiProperty({ enum: ['RECOMMEND', 'NOT_RECOMMEND', 'ABSTAIN'] }) decision!: string;
  @ApiProperty() comment!: string;
}
export class ElectionNominationDto extends PlanRecordDto {
  @ApiProperty() electionId!: string;
  @ApiProperty() category!: string;
  @ApiProperty({ enum: ['TEAM', 'SHOW', 'PERSON', 'ORG'] }) targetType!: string;
  @ApiProperty() targetId!: string;
  @ApiProperty() targetName!: string;
  @ApiProperty() reason!: string;
  @ApiProperty() citation!: string;
  @ApiProperty({ enum: ['SUBMITTED', 'ACCEPTED', 'REJECTED', 'WINNER'] }) status!: string;
  @ApiPropertyOptional() nominatorId?: string;
  @ApiPropertyOptional({ type: () => ElectionReviewDto }) myReview?: ElectionReviewDto;
}
export class ElectionResultDto {
  @ApiProperty() id!: string;
  @ApiProperty() category!: string;
  @ApiProperty({ enum: ['TEAM', 'SHOW', 'PERSON', 'ORG'] }) targetType!: string;
  @ApiProperty() targetId!: string;
  @ApiProperty() targetName!: string;
  @ApiProperty() citation!: string;
}
export class ElectionQueryDto extends PlanListQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) declare lang?: string;
}
