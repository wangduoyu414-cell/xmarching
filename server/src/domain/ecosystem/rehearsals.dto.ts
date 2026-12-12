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
  IsISO8601,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

const ulid = /^[0-9A-HJKMNP-TV-Z]{26}$/;
const intents = ['YES', 'NO', 'UNSURE'];
const confirmations = ['READY', 'HELP'];
const attendance = ['PRESENT', 'ABSENT', 'UNMARKED'];
export class SeatInputDto {
  @ApiProperty() @Matches(ulid) memberId!: string;
  @ApiProperty({ maxLength: 160 }) @IsString() @Matches(/\S/) @MaxLength(160) position!: string;
}
export class RehearsalPlanDto {
  @ApiPropertyOptional() @IsOptional() @Matches(ulid) id?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) version?: number;
  @ApiPropertyOptional() @IsOptional() @Matches(ulid) showId?: string;
  @ApiProperty({ maxLength: 120 }) @IsString() @Matches(/\S/) @MaxLength(120) title!: string;
  @ApiProperty({ maxLength: 120 }) @IsString() @Matches(/\S/) @MaxLength(120) venue!: string;
  @ApiProperty({ maxLength: 64 }) @IsString() @Matches(/\S/) @MaxLength(64) edition!: string;
  @ApiProperty({ type: String, format: 'date-time' })
  @IsISO8601({ strict: true })
  @Matches(/(Z|[+-]\d{2}:\d{2})$/)
  startsAt!: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() cancelled?: boolean;
  @ApiProperty({ type: [SeatInputDto], minItems: 1, maxItems: 500 })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ArrayUnique((s: SeatInputDto) => s?.memberId)
  @ValidateNested({ each: true })
  @Type(() => SeatInputDto)
  seats!: SeatInputDto[];
}
export class RehearsalReplyDto {
  @ApiProperty() @IsInt() @Min(1) version!: number;
  @ApiProperty() @IsInt() @Min(1) seatVersion!: number;
  @ApiProperty({ enum: intents }) @IsIn(intents) intent!: string;
  @ApiProperty({ enum: confirmations }) @IsIn(confirmations) confirmation!: string;
}
export class RollCallDto {
  @ApiProperty() @IsInt() @Min(1) version!: number;
  @ApiProperty() @IsInt() @Min(1) seatVersion!: number;
  @ApiProperty() @Matches(ulid) memberId!: string;
  @ApiProperty({ enum: attendance }) @IsIn(attendance) attendance!: string;
}
export class RehearsalMemberDto {
  @ApiProperty() memberId!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: String, nullable: true }) sectionCode!: string | null;
}
export class RehearsalSeatDto extends RehearsalMemberDto {
  @ApiProperty() version!: number;
  @ApiProperty() position!: string;
  @ApiProperty({ type: String, nullable: true }) previous!: string | null;
  @ApiProperty({ type: String, nullable: true }) intent!: string | null;
  @ApiProperty({ type: String, nullable: true }) confirmation!: string | null;
  @ApiProperty({ type: String, nullable: true }) attendance!: string | null;
}
export class RehearsalDto {
  @ApiProperty() id!: string;
  @ApiProperty() version!: number;
  @ApiProperty() title!: string;
  @ApiProperty() venue!: string;
  @ApiProperty() edition!: string;
  @ApiProperty({ type: String, nullable: true }) showId!: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) startsAt!: Date;
  @ApiProperty() cancelled!: boolean;
  @ApiProperty({ type: [RehearsalSeatDto] }) seats!: RehearsalSeatDto[];
}
export class RehearsalBoardDto {
  @ApiProperty({ type: [RehearsalMemberDto] }) members!: RehearsalMemberDto[];
  @ApiProperty({ type: [RehearsalDto] }) sessions!: RehearsalDto[];
}
