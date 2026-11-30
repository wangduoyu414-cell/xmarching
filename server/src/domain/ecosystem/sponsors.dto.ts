import { ApiProperty, PartialType, PickType } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength, IsInt, Min } from 'class-validator';
export const SPONSOR_TYPES = ['COURSE', 'CHALLENGE', 'CLINIC', 'EVENT', 'YEARBOOK'] as const;
export type SponsorType = (typeof SPONSOR_TYPES)[number];
export class SponsorDto {
  @ApiProperty({ type: String, nullable: true }) orgId!: string | null;
  @ApiProperty() orgName!: string;
  @ApiProperty({ type: String, nullable: true }) orgSlug!: string | null;
  @ApiProperty({ enum: ['赞助'] }) label!: '赞助';
}
export class SponsorInputDto {
  @ApiProperty({ enum: SPONSOR_TYPES }) @IsIn(SPONSOR_TYPES) targetType!: SponsorType;
  @ApiProperty() @IsString() @MaxLength(26) targetId!: string;
  @ApiProperty({ type: String, nullable: true }) @IsOptional() @IsString() @MaxLength(26) orgId!:
    string | null;
}
export class SponsorPatchDto extends PartialType(PickType(SponsorInputDto, ['orgId'] as const)) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}
export class SponsorRecordDto extends SponsorInputDto {
  @ApiProperty() id!: string;
  @ApiProperty() version!: number;
}
