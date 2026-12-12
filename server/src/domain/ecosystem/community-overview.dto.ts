import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
export class CommunityOverviewQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(35) lang?: string;
}
export class CommunityPhaseDto {
  @ApiProperty({ enum: ['WINTER', 'SPRING', 'SHOW', 'REVIEW'] }) code!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ format: 'date' }) startsOn!: string;
  @ApiProperty({ format: 'date' }) endsOn!: string;
}
export class CommunityKeyDateDto {
  @ApiProperty({ format: 'date' }) date!: string;
  @ApiProperty() label!: string;
  @ApiProperty() eventSlug!: string;
}
export class CommunityCountsDto {
  @ApiProperty({
    type: 'integer',
    nullable: true,
    description: '最近已计算的赛季活跃乐团；无快照或 analytics/graph 关闭为 null',
  })
  activeTeams!: number | null;
  @ApiProperty({ type: 'integer', nullable: true }) shows!: number | null;
  @ApiProperty({
    type: 'integer',
    nullable: true,
    description: '社区问答实现后接入；关闭或未实现为 null',
  })
  answeredQuestions!: number | null;
  @ApiProperty({
    type: 'integer',
    nullable: true,
    description: '本季认领通过且当前公开的机构数；所属开关关闭为 null',
  })
  newOrgs!: number | null;
}
export class CommunityOverviewDto {
  @ApiProperty() writeEnabled!: boolean;
  @ApiProperty({ type: 'integer' }) year!: number;
  @ApiProperty({ type: CommunityPhaseDto, nullable: true }) phase!: CommunityPhaseDto | null;
  @ApiProperty({ type: [CommunityKeyDateDto] }) keyDates!: CommunityKeyDateDto[];
  @ApiProperty({ type: CommunityCountsDto }) counts!: CommunityCountsDto;
  @ApiProperty({ type: String, nullable: true, format: 'date' }) activeTeamsAsOf!: string | null;
  @ApiProperty() yearbookPublished!: boolean;
}
